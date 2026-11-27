import "server-only";
import { headers } from "next/headers";

export type RequestInfo = { ip: string; userAgent: string };

export function ipFromHeaders(h: Headers): string {
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 64);
  return (h.get("x-real-ip") ?? "unknown").slice(0, 64);
}

export async function requestInfo(): Promise<RequestInfo> {
  const h = await headers();
  return { ip: ipFromHeaders(h), userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

/**
 * Blocks cross-site state-changing requests. Server Actions already verify
 * Origin; Route Handlers call this explicitly for non-GET methods.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
