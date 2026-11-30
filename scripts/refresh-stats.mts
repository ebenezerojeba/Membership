/** Recomputes duplicate flags and the analytics snapshot.  npm run stats:refresh */
import { loadEnv, shutdown } from "./_bootstrap";
await loadEnv();
const { connectDB } = await import("@/lib/db/connect");
const { refreshStatsSnapshot, scanDuplicates } = await import("@/lib/analytics/compute");
await connectDB();
console.log("Duplicate scan:", await scanDuplicates());
const s = await refreshStatsSnapshot();
console.log(`Snapshot refreshed in ${s.durationMs} ms — ${s.data.totals.members} members.`);
await shutdown(0);
