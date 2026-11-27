import "server-only";
import { connectDB } from "@/lib/db/connect";
import { RateLimit } from "@/lib/models";

/**
 * Fixed-window rate limiter backed by MongoDB, so limits hold across all
 * serverless instances. Expired windows are removed by a TTL index.
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<{ ok: boolean; remaining: number; retryAfter: number }> {
  await connectDB();
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds * 1000;
  const windowKey = `${key}:${windowStart}`;
  const expiresAt = new Date(windowStart + windowSeconds * 1000);
  const doc = await RateLimit.findOneAndUpdate(
    { key: windowKey },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: "after" },
  ).lean<{ count: number }>();
  const count = doc?.count ?? 1;
  return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfter: Math.ceil((expiresAt.getTime() - now) / 1000) };
}

export const LIMITS = {
  loginPerIp: { limit: 20, window: 15 * 60 },
  loginPerAccount: { limit: 8, window: 15 * 60 },
  apiPerUser: { limit: 600, window: 60 },
  searchPerUser: { limit: 120, window: 60 },
  exportPerUser: { limit: 10, window: 60 * 60 },
} as const;
