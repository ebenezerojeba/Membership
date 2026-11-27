"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { connectDB } from "@/lib/db/connect";
import { AdminUser } from "@/lib/models";
import { verifyPassword, verifyAgainstDummy, hashPassword, passwordProblems } from "@/lib/auth/password";
import { createSession, destroyCurrentSession, getCurrentUser, revokeAllSessions } from "@/lib/auth/session";
import { rateLimit, LIMITS } from "@/lib/security/rate-limit";
import { requestInfo } from "@/lib/security/request";
import { audit } from "@/lib/services/audit";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: boolean } | undefined;

const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
  password: z.string().min(1, "Enter your password").max(200),
  next: z.string().optional(),
});

const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;
const GENERIC = "Incorrect email or password.";

export async function loginAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  }
  const { email, password, next } = parsed.data;
  const info = await requestInfo();

  const [ipLimit, acctLimit] = await Promise.all([
    rateLimit(`login-ip:${info.ip}`, LIMITS.loginPerIp.limit, LIMITS.loginPerIp.window),
    rateLimit(`login-acct:${email}`, LIMITS.loginPerAccount.limit, LIMITS.loginPerAccount.window),
  ]);
  if (!ipLimit.ok || !acctLimit.ok) {
    await audit(null, { action: "auth.login", outcome: "denied", actorEmail: email, summary: "Rate limit exceeded" });
    return { error: `Too many sign-in attempts. Try again in ${Math.ceil(Math.max(ipLimit.retryAfter, acctLimit.retryAfter) / 60)} minutes.` };
  }

  await connectDB();
  const user = await AdminUser.findOne({ email }).select("+passwordHash");
  if (!user) {
    await verifyAgainstDummy(password);
    await audit(null, { action: "auth.login", outcome: "failure", actorEmail: email, summary: "Unknown account" });
    return { error: GENERIC };
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await verifyAgainstDummy(password);
    await audit(null, { action: "auth.login", outcome: "denied", actorEmail: email, targetType: "AdminUser", targetId: user._id.toString(), summary: "Account locked" });
    return { error: "This account is temporarily locked after repeated failed attempts. Try again later or contact a Super Admin." };
  }
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok || user.status !== "active") {
    const failures = (user.failedLoginCount ?? 0) + 1;
    const lock = failures >= MAX_FAILURES;
    await AdminUser.updateOne(
      { _id: user._id },
      lock ? { $set: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } } : { $set: { failedLoginCount: failures } },
    );
    await audit(null, {
      action: "auth.login",
      outcome: "failure",
      actorEmail: email,
      targetType: "AdminUser",
      targetId: user._id.toString(),
      summary: user.status !== "active" ? "Suspended account" : lock ? "Wrong password — account locked" : "Wrong password",
    });
    return { error: GENERIC };
  }

  await AdminUser.updateOne({ _id: user._id }, { $set: { failedLoginCount: 0, lastLoginAt: new Date(), lastLoginIp: info.ip }, $unset: { lockedUntil: 1 } });
  await createSession(user._id.toString(), info);
  await audit({ id: user._id.toString(), email: user.email, role: user.role as never }, { action: "auth.login", summary: "Signed in" });

  if (user.mustChangePassword) redirect("/change-password");
  redirect(next && /^\/admin(\/|$)/.test(next) && !next.startsWith("//") ? next : "/admin");
}

export async function logoutAction() {
  const user = await getCurrentUser();
  if (user) await audit(user, { action: "auth.logout", summary: "Signed out" });
  await destroyCurrentSession();
  redirect("/login?signedOut=1");
}

const ChangeSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    password: z.string().min(1, "Enter a new password"),
    confirm: z.string().min(1, "Confirm the new password"),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });

export async function changePasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const parsed = ChangeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const { current, password } = parsed.data;
  const problems = passwordProblems(password, [user.email, user.name]);
  if (problems.length) return { fieldErrors: { password: `Use ${problems.join(", ")}.` } };
  const rl = await rateLimit(`pwchange:${user.id}`, 10, 900);
  if (!rl.ok) return { error: "Too many attempts. Try again later." };

  await connectDB();
  const doc = await AdminUser.findById(user.id).select("+passwordHash");
  if (!doc || !(await verifyPassword(current, doc.passwordHash))) {
    await audit(user, { action: "auth.password_change", outcome: "failure", summary: "Wrong current password" });
    return { fieldErrors: { current: "Current password is incorrect" } };
  }
  if (await verifyPassword(password, doc.passwordHash)) return { fieldErrors: { password: "Choose a password different from the current one." } };
  doc.passwordHash = await hashPassword(password);
  doc.mustChangePassword = false;
  doc.passwordChangedAt = new Date();
  await doc.save();
  await revokeAllSessions(user.id, user.sessionId);
  await audit(user, { action: "auth.password_change", summary: "Password changed; other sessions revoked" });
  redirect("/admin?passwordChanged=1");
}
