import "server-only";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { getCurrentUser, type CurrentUser } from "./session";
import type { Permission } from "./permissions";
import { audit } from "@/lib/services/audit";
import { isSameOrigin } from "@/lib/security/request";
import { rateLimit, LIMITS } from "@/lib/security/rate-limit";

/** For admin pages: redirects to login when signed out, or to the dashboard when not permitted. */
export async function requireUser(perm?: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (perm && !user.permissions.includes(perm)) {
    await audit(user, { action: "access.denied", outcome: "denied", summary: `Page requires ${perm}` });
    redirect("/admin?denied=1");
  }
  return user;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** For server actions: throws instead of redirecting so the caller can report it. */
export async function actionUser(perm?: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "Your session has expired. Please sign in again.");
  if (perm && !user.permissions.includes(perm)) {
    await audit(user, { action: "access.denied", outcome: "denied", summary: `Action requires ${perm}` });
    throw new HttpError(403, "You do not have permission to do that.");
  }
  return user;
}

/**
 * For route handlers: authenticates, authorises, rate-limits and enforces
 * same-origin for state-changing methods. Returns a user or an error response.
 */
export async function apiUser(req: Request, perm?: Permission, opts: { limit?: { limit: number; window: number }; bucket?: string } = {}): Promise<CurrentUser | NextResponse> {
  if (req.method !== "GET" && req.method !== "HEAD" && !isSameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (user.mustChangePassword) return NextResponse.json({ error: "Password change required" }, { status: 403 });
  if (perm && !user.permissions.includes(perm)) {
    await audit(user, { action: "access.denied", outcome: "denied", summary: `API requires ${perm}`, metadata: { path: new URL(req.url).pathname } });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const lim = opts.limit ?? LIMITS.apiPerUser;
  const rl = await rateLimit(`${opts.bucket ?? "api"}:${user.id}`, lim.limit, lim.window);
  if (!rl.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
  return user;
}

export function isResponse(x: unknown): x is NextResponse {
  return x instanceof NextResponse;
}
