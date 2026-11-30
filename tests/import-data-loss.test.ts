/** Regression: a dropped connection must never make the importer skip a batch. Made-up records only. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ImportJob, ImportStagingRow, Member } from "@/lib/models";
import { analyzeSlice, commitSlice, confirmJob } from "@/lib/import/engine";
import { MEMBER_FIELDS } from "@/lib/import/normalize";

let server: MongoMemoryServer;
const file = path.join(os.tmpdir(), `loss-${process.pid}.csv`);
const opts = { owner: "t", timeBudgetMs: 60_000 };
const newJob = () => ImportJob.create({ fileName: "l.csv", fileType: "csv", origin: "cli", storage: { kind: "local", localPath: file }, mapping: Object.fromEntries(MEMBER_FIELDS.map((x) => [x, x])), status: "uploaded" });

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "loss" });
  await Promise.all([ImportStagingRow.syncIndexes(), Member.syncIndexes()]);
  fs.writeFileSync(file, [MEMBER_FIELDS.join(","), ...Array.from({ length: 6000 }, (_, i) => `APC240110${String(i).padStart(6, "0")},A,,B,08031234567,LAGOS,AGEGE,KEKE,2026-01-01`)].join("\n"));
});
beforeEach(async () => {
  await Promise.all([ImportStagingRow.deleteMany({}), Member.deleteMany({}), ImportJob.deleteMany({})]);
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
  fs.rmSync(file, { force: true });
});

/** Breaks the second batch insert in the given way, once. */
function breakSecondInsert(how: "throws" | "silently stores nothing") {
  const col = ImportStagingRow.collection;
  const real = col.insertMany.bind(col);
  let n = 0;
  vi.spyOn(col, "insertMany").mockImplementation((async (...a: Parameters<typeof real>) => {
    if (++n === 2) {
      if (how === "throws") throw Object.assign(new Error("connection lost"), { name: "MongoBulkWriteError", writeErrors: [] });
      return { acknowledged: true, insertedCount: 0, insertedIds: {} };
    }
    return real(...a);
  }) as never);
}

for (const how of ["throws", "silently stores nothing"] as const) {
  it(`does not move past a batch whose insert ${how}, and recovers on retry`, async () => {
    const job = await newJob();
    breakSecondInsert(how);
    await expect(analyzeSlice(job._id, opts)).rejects.toThrow();
    const j = (await ImportJob.findById(job._id).lean())!;
    expect([j.status, j.progress!.checkpointRow]).toEqual(["analyzing", 2001]);
    while (!(await analyzeSlice(job._id, opts)).done);
    expect((await ImportJob.findById(job._id).lean())!.summary!.validRows).toBe(6000);
  });
}

it("does not report success or discard the checked rows if members are missing", async () => {
  const job = await newJob();
  while (!(await analyzeSlice(job._id, opts)).done);
  await confirmJob(job._id, {}, "skip_existing");
  const col = Member.collection;
  const real = col.bulkWrite.bind(col);
  let n = 0;
  vi.spyOn(col, "bulkWrite").mockImplementation((async (...a: Parameters<typeof real>) => (++n === 2 ? { modifiedCount: 0 } : real(...a))) as never);
  await expect(commitSlice(job._id, opts)).rejects.toThrow(/missing/i);
  vi.restoreAllMocks();
  expect(await ImportStagingRow.countDocuments()).toBe(6000);
  while (!(await commitSlice(job._id, opts)).done);
  expect(await Member.countDocuments()).toBe(6000);
  expect((await ImportJob.findById(job._id).lean())!.status).toBe("completed");
});
