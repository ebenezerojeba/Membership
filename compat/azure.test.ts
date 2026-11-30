/**
 * Does this database support what the platform does? Synthetic records only,
 * in a uniquely named database that is dropped afterwards.
 *   npm run compat:azure     (reads AZURE_MONGODB_URI from .env.azure.local)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import dns from "node:dns";
import { afterAll, beforeAll, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ALL_PERMISSIONS } from "@/lib/auth/permissions";

const DB = `compat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
let mem: MongoMemoryServer | undefined;
let connected = false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "compat-"));
const HEADER = "member_id,first_name,middle_name,last_name,home_phone,state,lga,ward,registration_date";
const line = (i: number, last = `PERSON${String.fromCharCode(65 + (i % 26))}`, id = `APC240110${String(i).padStart(6, "0")}`) =>
  [id, "TEST", "", last, `0803${1000000 + i}`, "LAGOS", "AGEGE", "ORILE AGEGE/OKO OBA", "2026-01-15"].join(",");
const user = { id: new mongoose.Types.ObjectId().toHexString(), email: "t@test.local", name: "Test", role: "SUPER_ADMIN" as const, roleName: "x", permissions: ALL_PERMISSIONS, mustChangePassword: false, sessionId: "s" };
const M = () => import("@/lib/models");

async function runImport(lines: string[], policy: "skip_existing" | "update_source") {
  const m = await M();
  const e = await import("@/lib/import/engine");
  const { suggestMapping } = await import("@/lib/import/normalize");
  const file = path.join(dir, `${Math.random()}.csv`);
  fs.writeFileSync(file, [HEADER, ...lines].join("\n"));
  const job = await m.ImportJob.create({ fileName: "t.csv", fileType: "csv", origin: "cli", storage: { kind: "local", localPath: file }, mapping: suggestMapping(HEADER.split(",")), status: "uploaded" });
  const opts = { owner: e.newLockOwner("compat"), timeBudgetMs: 1 };
  while (!(await e.analyzeSlice(job._id, opts)).done);
  const summary = (await m.ImportJob.findById(job._id).lean())!.summary!;
  await e.confirmJob(job._id, { name: "t" }, policy);
  while (!(await e.commitSlice(job._id, opts)).done);
  return { summary, result: (await m.ImportJob.findById(job._id).lean())!.result! };
}

beforeAll(async () => {
  let uri: string;
  if (process.env.COMPAT_DRY_RUN === "1") {
    mem = await MongoMemoryServer.create();
    uri = mem.getUri();
  } else {
    if (!fs.existsSync(".env.azure.local")) throw new Error("Create .env.azure.local with AZURE_MONGODB_URI first");
    process.loadEnvFile(".env.azure.local");
    uri = process.env.AZURE_MONGODB_URI ?? "";
    const host = uri.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/)?.[1] ?? "";
    if (!/\.azure\.com(:\d+)?$/.test(host)) throw new Error("AZURE_MONGODB_URI is not an Azure address; refusing to run");
    for (const s of [dns.getServers(), ["9.9.9.9"], ["1.1.1.1"], ["8.8.8.8"]]) {
      const r = new dns.promises.Resolver({ timeout: 4000, tries: 1 });
      r.setServers(s);
      const ok = await r.resolveSrv(`_mongodb._tcp.${host}`).then(() => true, () => false);
      if (ok) {
        dns.setServers(s);
        break;
      }
    }
  }
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = DB;
  process.env.SESSION_SECRET = "x".repeat(40);
  await (await import("@/lib/db/connect")).connectDB();
  connected = true;
});

afterAll(async () => {
  // only ever drops the database this run created
  if (connected && mongoose.connection.db?.databaseName === DB) await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  await mem?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

it("creates every index and the reference data", async () => {
  const problems: string[] = [];
  for (const [name, m] of Object.entries(await M())) {
    if (typeof m !== "function") continue;
    await (m as unknown as { createIndexes: () => Promise<unknown> }).createIndexes().catch((e: Error) => problems.push(`${name}: ${e.message}`));
  }
  expect(problems).toEqual([]);
  await (await import("@/lib/services/seed")).seedReferenceData();
  expect(await (await M()).GeographicReference.countDocuments()).toBe(303);
});

it("imports with duplicates, quarantine and pauses; re-import adds nothing", async () => {
  const lines = [...Array.from({ length: 5000 }, (_, i) => line(i)), line(7, "DUPLICATE"), line(1, "X", "")];
  const a = await runImport(lines, "skip_existing");
  expect(a.summary).toMatchObject({ validRows: 5000, quarantinedRows: 2, duplicateInFile: 1 });
  expect(a.result.inserted).toBe(5000);
  const b = await runImport(lines.slice(0, 3000), "skip_existing");
  expect(b.summary.existingInDb).toBe(3000);
  expect(await (await M()).Member.countDocuments()).toBe(5000);
});

it("rejects duplicate member IDs", async () => {
  await expect((await M()).Member.collection.insertOne({ memberId: "APC240110000001" })).rejects.toThrow(/duplicate|E11000/i);
});

it("searches, filters and sorts", async () => {
  const { searchMembers } = await import("@/lib/services/members");
  expect((await searchMembers(user, { q: "test persona" })).total).toBe(Math.ceil(5000 / 26));
  expect((await searchMembers(user, { q: "APC240110000042" })).total).toBe(1);
  expect((await searchMembers(user, { lga: "AGEGE", sort: "registrationDate", dir: "desc", page: 100 })).rows.length).toBe(25);
  expect((await searchMembers(user, {})).total).toBe(5000);
});

it("saves corrections, and later imports do not overwrite them", async () => {
  const { updateMember } = await import("@/lib/services/members");
  const { Member } = await M();
  const id = "APC240110000010";
  const before = await Member.findOne({ memberId: id }).lean();
  await updateMember(user, id, { expectedUpdatedAt: before!.updatedAt.toISOString(), reason: "compat test", changes: { lastName: "CORRECTED" } });
  await runImport([line(10, "FROMFILE"), line(11, "FROMFILE")], "update_source");
  expect((await Member.findOne({ memberId: id }).lean())!.lastName).toBe("CORRECTED");
  expect((await Member.findOne({ memberId: "APC240110000011" }).lean())!.lastName).toBe("FROMFILE");
});

it("finds duplicates, acknowledges flags and computes analytics", async () => {
  const c = await import("@/lib/analytics/compute");
  const { acknowledgeFlags } = await import("@/lib/services/members");
  const { Member } = await M();
  await Member.updateOne({ memberId: "APC240110000020" }, { $set: { phone: "08031000021" } });
  expect((await c.scanDuplicates()).sharedPhone).toBe(2);
  const severity = async () => (await Member.findOne({ memberId: "APC240110000021" }).lean())!.quality!.severity;
  expect(await severity()).toBe("warning");
  await acknowledgeFlags(user, "APC240110000021", ["shared_phone"], "ok");
  expect(await severity()).not.toBe("warning");
  const s = (await c.refreshStatsSnapshot()).data;
  expect(s.totals.members).toBe(5000);
  expect(s.byMonth).toEqual([{ month: "2026-01", count: 5000 }]);
  expect(s.duplicates.sharedPhoneGroups).toBe(1);
});

it("stores uploads in chunks, rate-limits, and groups duplicates", async () => {
  const m = await M();
  const { openByteStream } = await import("@/lib/import/readers");
  const jobId = new mongoose.Types.ObjectId();
  const size = 4 * 1024 * 1024;
  await m.ImportUploadChunk.updateOne({ jobId, index: 0 }, { $set: { data: Buffer.alloc(size, 1), size } }, { upsert: true });
  let n = 0;
  for await (const c of openByteStream({ kind: "chunks", jobId })) n += (c as Buffer).length;
  expect(n).toBe(size);
  const { rateLimit } = await import("@/lib/security/rate-limit");
  const r: boolean[] = [];
  for (let i = 0; i < 3; i++) r.push((await rateLimit("compat", 2, 3600)).ok);
  expect(r).toEqual([true, true, false]);
  const g = await m.Member.aggregate([
    { $match: { "quality.flags": "shared_phone" } },
    { $group: { _id: "$phone", n: { $sum: 1 }, members: { $push: { memberId: "$memberId" } } } },
    { $match: { n: { $gt: 1 } } },
    { $sort: { n: -1, _id: 1 } },
  ]);
  expect(g.length).toBe(1);
});
