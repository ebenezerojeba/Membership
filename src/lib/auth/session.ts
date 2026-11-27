import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/db/connect";
import { env } from "@/lib/env";
import { AdminUser, Session } from "@/lib/models";
import { roleDef, type Permission, type RoleKey } from "./permissions";

export const SESSION_COOKIE = "apc_session";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: RoleKey;
  roleName: string;
  permissions: Permission[];
  mustChangePassword: boolean;
  sessionId: string;
};

function hashToken(token: string): string {
  return crypto.createHmac("sha256", env().SESSION_SECRET).update(token).digest("base64url");
}

export async function createSession(userId: string, info: { ip: string; userAgent: string }) {
  await connectDB();
  const token = crypto.randomBytes(32).toString("base64url");
  const { SESSION_MAX_HOURS, NODE_ENV } = env();
  const expiresAt = new Date(Date.now() + SESSION_MAX_HOURS * 3600_000);
  await Session.create({ tokenHash: hashToken(token), userId, expiresAt, ip: info.ip, userAgent: info.userAgent });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    priority: "high",
  });
}

/** Validates the session cookie against the database. Memoised per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  await connectDB();
  const session = await Session.findOne({ tokenHash: hashToken(token), revokedAt: { $exists: false } }).lean<{
    _id: { toString(): string };
    userId: { toString(): string };
    lastSeenAt: Date;
    expiresAt: Date;
  }>();
  if (!session) return null;
  const now = Date.now();
  const idleMs = env().SESSION_IDLE_MINUTES * 60_000;
  if (session.expiresAt.getTime() < now || session.lastSeenAt.getTime() + idleMs < now) {
    await Session.updateOne({ _id: session._id }, { $set: { revokedAt: new Date() } });
    return null;
  }
  const user = await AdminUser.findById(session.userId).lean<{
    _id: { toString(): string };
    email: string;
    name: string;
    role: string;
    status: string;
    mustChangePassword?: boolean;
  }>();
  if (!user || user.status !== "active") return null;
  const role = roleDef(user.role);
  if (!role) return null;
  if (now - session.lastSeenAt.getTime() > 60_000) {
    await Session.updateOne({ _id: session._id }, { $set: { lastSeenAt: new Date() } });
  }
  return {
    id: user._id.toString(),
    email: user.email,
    name: user.name,
    role: role.key,
    roleName: role.name,
    permissions: role.permissions,
    mustChangePassword: !!user.mustChangePassword,
    sessionId: session._id.toString(),
  };
});

export async function destroyCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await connectDB();
    await Session.updateOne({ tokenHash: hashToken(token) }, { $set: { revokedAt: new Date() } });
  }
  jar.delete(SESSION_COOKIE);
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string) {
  await connectDB();
  await Session.updateMany(
    { userId, revokedAt: { $exists: false }, ...(exceptSessionId ? { _id: { $ne: exceptSessionId } } : {}) },
    { $set: { revokedAt: new Date() } },
  );
}

export function can(user: Pick<CurrentUser, "permissions"> | null | undefined, perm: Permission): boolean {
  return !!user && user.permissions.includes(perm);
}
