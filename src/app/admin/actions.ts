"use server";

import { revalidatePath } from "next/cache";
import { actionUser } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { refreshStats } from "@/lib/services/stats";
import { scanDuplicates } from "@/lib/analytics/compute";
import { connectDB } from "@/lib/db/connect";
import { audit } from "@/lib/services/audit";
import { rateLimit } from "@/lib/security/rate-limit";

export async function refreshStatsAction(): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("analytics.read");
    const rl = await rateLimit(`stats-refresh:${user.id}`, 6, 600);
    if (!rl.ok) return { ok: false, error: "Statistics were refreshed recently. Please wait a few minutes." };
    await connectDB();
    if (user.permissions.includes("quality.resolve")) await scanDuplicates();
    const s = await refreshStats();
    await audit(user, { action: "stats.refresh", summary: `Recomputed analytics in ${s.durationMs} ms` });
    revalidatePath("/admin", "layout");
    return { ok: true, message: `Statistics refreshed in ${(s.durationMs / 1000).toFixed(1)} s` };
  });
}
