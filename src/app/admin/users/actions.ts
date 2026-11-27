"use server";

import { z } from "zod";
import { Types } from "mongoose";
import { revalidatePath } from "next/cache";
import { actionUser } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { connectDB } from "@/lib/db/connect";
import { AdminUser } from "@/lib/models";
import { audit } from "@/lib/services/audit";
import { generateTemporaryPassword, hashPassword } from "@/lib/auth/password";
import { revokeAllSessions, type CurrentUser } from "@/lib/auth/session";
import { roleDef, SYSTEM_ROLES } from "@/lib/auth/permissions";

const ROLE_KEYS = SYSTEM_ROLES.map((r) => r.key) as [string, ...string[]];

function rank(role: string) {
  return roleDef(role)?.rank ?? 0;
}

/** Super Admins manage everyone; others may only manage roles strictly below their own. */
function canManage(actor: CurrentUser, targetRole: string) {
  return actor.role === "SUPER_ADMIN" || rank(targetRole) < rank(actor.role);
}

const CreateSchema = z.object({
  name: z.string().trim().min(2, "Enter the full name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email").max(200),
  role: z.enum(ROLE_KEYS),
});

export async function createUserAction(input: unknown): Promise<ActionResult & { password?: string }> {
  let password: string | undefined;
  const r = await wrap(async () => {
    const actor = await actionUser("users.manage");
    const p = CreateSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    if (!canManage(actor, p.data.role)) return { ok: false, error: "You cannot create accounts with that role." };
    await connectDB();
    if (await AdminUser.exists({ email: p.data.email })) return { ok: false, error: "An account with this email already exists." };
    password = generateTemporaryPassword();
    const u = await AdminUser.create({ ...p.data, passwordHash: await hashPassword(password), mustChangePassword: true, status: "active", createdBy: new Types.ObjectId(actor.id) });
    await audit(actor, { action: "user.create", targetType: "AdminUser", targetId: u._id.toString(), summary: `Created ${p.data.role} account for ${p.data.email}` });
    revalidatePath("/admin/users");
    return { ok: true, message: "Account created" };
  });
  return r.ok ? { ...r, password } : r;
}

async function loadTarget(actor: CurrentUser, id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new Error("Invalid id");
  await connectDB();
  const u = await AdminUser.findById(id);
  if (!u) throw new Error("User not found");
  return u;
}

async function superAdminCount() {
  return AdminUser.countDocuments({ role: "SUPER_ADMIN", status: "active" });
}

export async function updateUserAction(id: string, input: { role?: string; status?: "active" | "suspended"; unlock?: boolean; revokeSessions?: boolean }): Promise<ActionResult> {
  return wrap(async () => {
    const actor = await actionUser("users.manage");
    const u = await loadTarget(actor, id);
    if (!canManage(actor, u.role)) return { ok: false, error: "You cannot manage this account." };
    const changes: string[] = [];
    if (input.role && input.role !== u.role) {
      if (!ROLE_KEYS.includes(input.role)) return { ok: false, error: "Unknown role" };
      if (u._id.toString() === actor.id) return { ok: false, error: "You cannot change your own role." };
      if (!canManage(actor, input.role)) return { ok: false, error: "You cannot assign that role." };
      if (u.role === "SUPER_ADMIN" && (await superAdminCount()) <= 1) return { ok: false, error: "There must always be at least one active Super Admin." };
      changes.push(`role ${u.role} → ${input.role}`);
      u.role = input.role;
    }
    if (input.status && input.status !== u.status) {
      if (u._id.toString() === actor.id) return { ok: false, error: "You cannot suspend your own account." };
      if (input.status === "suspended" && u.role === "SUPER_ADMIN" && (await superAdminCount()) <= 1) return { ok: false, error: "There must always be at least one active Super Admin." };
      changes.push(`status → ${input.status}`);
      u.status = input.status;
    }
    if (input.unlock) {
      u.lockedUntil = undefined;
      u.failedLoginCount = 0;
      changes.push("unlocked");
    }
    await u.save();
    if (input.revokeSessions || input.status === "suspended" || input.role) {
      await revokeAllSessions(u._id.toString());
      changes.push("sessions revoked");
    }
    await audit(actor, { action: "user.update", targetType: "AdminUser", targetId: id, summary: `${u.email}: ${changes.join(", ") || "no change"}` });
    revalidatePath("/admin/users");
    return { ok: true, message: changes.length ? `Updated: ${changes.join(", ")}` : "No changes" };
  });
}

export async function resetPasswordAction(id: string): Promise<ActionResult & { password?: string }> {
  let password: string | undefined;
  const r = await wrap(async () => {
    const actor = await actionUser("users.manage");
    const u = await loadTarget(actor, id);
    if (!canManage(actor, u.role)) return { ok: false, error: "You cannot manage this account." };
    if (u._id.toString() === actor.id) return { ok: false, error: "Use Change password for your own account." };
    password = generateTemporaryPassword();
    await AdminUser.updateOne({ _id: u._id }, { $set: { passwordHash: await hashPassword(password), mustChangePassword: true, failedLoginCount: 0 }, $unset: { lockedUntil: 1 } });
    await revokeAllSessions(u._id.toString());
    await audit(actor, { action: "user.password_reset", targetType: "AdminUser", targetId: id, summary: `Issued temporary password for ${u.email}` });
    return { ok: true, message: "Temporary password issued" };
  });
  return r.ok ? { ...r, password } : r;
}
