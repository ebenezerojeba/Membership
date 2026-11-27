import "server-only";
import { revalidateTag } from "next/cache";
import { connectDB } from "@/lib/db/connect";
import { StatsSnapshot } from "@/lib/models";
import { refreshStatsSnapshot, type Stats } from "@/lib/analytics/compute";
import { TAGS } from "./public";

export type Snapshot = { computedAt: string; durationMs: number; data: Stats };

/** Reads the latest analytics snapshot, computing it on first use. */
export async function getStats(): Promise<Snapshot> {
  await connectDB();
  const snap = await StatsSnapshot.findOne({ key: "global" }).lean<{ computedAt: Date; durationMs: number; data: Stats }>();
  if (snap) return { computedAt: snap.computedAt.toISOString(), durationMs: snap.durationMs ?? 0, data: snap.data };
  const fresh = await refreshStatsSnapshot();
  return { computedAt: fresh.computedAt.toISOString(), durationMs: fresh.durationMs, data: fresh.data };
}

export async function refreshStats(): Promise<Snapshot> {
  await connectDB();
  const fresh = await refreshStatsSnapshot();
  revalidateTag(TAGS.stats, "max");
  return { computedAt: fresh.computedAt.toISOString(), durationMs: fresh.durationMs, data: fresh.data };
}
