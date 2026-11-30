/**
 * Creates (or resets) a Super Admin account. A strong temporary password is
 * generated and printed once; the user must change it at first sign-in.
 *
 *   npm run admin:create -- --email you@example.org --name "Full Name"
 *   npm run admin:create -- --email you@example.org --reset
 */
import { loadEnv, arg, flag, shutdown } from "./_bootstrap";
await loadEnv();

const { connectDB } = await import("@/lib/db/connect");
const { AdminUser, AuditLog } = await import("@/lib/models");
const { hashPassword, generateTemporaryPassword } = await import("@/lib/auth/password");
const { seedReferenceData } = await import("@/lib/services/seed");

const email = (arg("email") ?? process.env.INITIAL_ADMIN_EMAIL ?? "").trim().toLowerCase();
const name = (arg("name") ?? process.env.INITIAL_ADMIN_NAME ?? "").trim();
const role = arg("role") ?? "SUPER_ADMIN";
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Provide a valid --email (or INITIAL_ADMIN_EMAIL).");
  await shutdown(1);
}

await connectDB();
await seedReferenceData();
const existing = await AdminUser.findOne({ email });
const password = generateTemporaryPassword();
const passwordHash = await hashPassword(password);

if (existing) {
  if (!flag("reset")) {
    console.error(`An account for ${email} already exists. Re-run with --reset to issue a new temporary password.`);
    await shutdown(1);
  }
  existing.passwordHash = passwordHash;
  existing.mustChangePassword = true;
  existing.failedLoginCount = 0;
  existing.lockedUntil = undefined;
  existing.status = "active";
  await existing.save();
  await AuditLog.create({ action: "user.password_reset", actorEmail: "system:cli", targetType: "AdminUser", targetId: existing._id.toString(), summary: `CLI password reset for ${email}` });
} else {
  if (!name) {
    console.error("Provide --name for a new account.");
    await shutdown(1);
  }
  const u = await AdminUser.create({ email, name, role, passwordHash, mustChangePassword: true, status: "active" });
  await AuditLog.create({ action: "user.create", actorEmail: "system:cli", targetType: "AdminUser", targetId: u._id.toString(), summary: `CLI created ${role} ${email}` });
}

console.log("\n  Account ready");
console.log(`  Email:              ${email}`);
console.log(`  Role:               ${existing?.role ?? role}`);
console.log(`  Temporary password: ${password}`);
console.log("\n  This password is shown once. It must be changed at first sign-in.\n");
await shutdown(0);
