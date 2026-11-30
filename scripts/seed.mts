/**
 * Seeds reference data: system roles, geographic reference (state, 20 LGAs,
 * 245 wards, 37 LCDAs pending verification) and default site settings.
 * Also creates all database indexes. Idempotent — safe to run any number of times.
 *
 *   npm run db:seed
 */
import { loadEnv, shutdown } from "./_bootstrap";
await loadEnv();

const { connectDB } = await import("@/lib/db/connect");
const { seedReferenceData } = await import("@/lib/services/seed");

const models = await import("@/lib/models");
await connectDB();
// Create every index explicitly (production builds never auto-create indexes).
for (const m of Object.values(models)) {
  if (typeof m === "function" && "syncIndexes" in m) await (m as unknown as { createIndexes: () => Promise<unknown> }).createIndexes();
}
console.log("Indexes ensured.");
const r = await seedReferenceData();
console.log("Seed complete:", r);
await shutdown(0);
