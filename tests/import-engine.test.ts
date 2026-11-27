/**
 * Integration tests for the import engine against a throwaway in-memory
 * MongoDB. Fixtures are synthetic test rows that exist only inside this test
 * database — they are never written to a real register.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ImportJob, ImportRowError, ImportStagingRow, Member, ImportHistory } from "@/lib/models";
import { analyzeSlice, commitSlice, confirmJob, newLockOwner } from "@/lib/import/engine";
import { suggestMapping } from "@/lib/import/normalize";
import { computeStats, scanDuplicates } from "@/lib/analytics/compute";

let server: MongoMemoryServer;
let dir: string;

const HEADER = "member_id,first_name,middle_name,last_name,home_phone,state,lga,ward,registration_date";
function row(i: number, extra: Partial<Record<string, string>> = {}) {
  const r = {
    member_id: `APC2401100${String(i).padStart(5, "0")}`,
    first_name: "TEST",
    middle_name: "",
    last_name: `PERSON${i}`,
    home_phone: `0803${String(1000000 + i).padStart(7, "0")}`,
    state: "LAGOS",
    lga: "AGEGE",
    ward: "ORILE AGEGE/OKO OBA",
    registration_date: "2026-01-15",
    ...extra,
  };
  return [r.member_id, r.first_name, r.middle_name, r.last_name, r.home_phone, r.state, r.lga, r.ward, r.registration_date].join(",");
}

function writeCsv(name: string, lines: string[]) {
  const p = path.join(dir, name);
  fs.writeFileSync(p, [HEADER, ...lines].join("\n"));
  return p;
}

async function createJob(file: string) {
  return ImportJob.create({
    fileName: path.basename(file),
    fileType: "csv",
    origin: "cli",
    storage: { kind: "local", localPath: file },
    mapping: suggestMapping(HEADER.split(",")),
    status: "uploaded",
  });
}

async function runAll(jobId: mongoose.Types.ObjectId, kind: "analyze" | "commit", budget = 60_000) {
  const owner = newLockOwner("test");
  for (let i = 0; i < 1000; i++) {
    const r = await (kind === "analyze" ? analyzeSlice : commitSlice)(jobId, { owner, timeBudgetMs: budget });
    if (r.done) return r;
  }
  throw new Error("did not finish");
}

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "test" });
  await Promise.all([Member.syncIndexes(), ImportStagingRow.syncIndexes(), ImportRowError.syncIndexes()]);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "apc-import-"));
});

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("import engine", () => {
  it("validates, quarantines and commits a file with mixed quality", async () => {
    const file = writeCsv("a.csv", [
      ...Array.from({ length: 5000 }, (_, i) => row(i)),
      row(10, { last_name: "DUPLICATE" }), // duplicate member ID within the file
      row(99999, { member_id: "" }), // no member ID
      row(5001, { home_phone: "12345" }), // invalid phone
      row(5002, { home_phone: "008031234567" }), // fixable phone
      row(5003, { lga: "ATLANTIS" }), // unknown LGA
    ]);
    const job = await createJob(file);
    await runAll(job._id, "analyze");
    const analyzed = await ImportJob.findById(job._id).lean();
    expect(analyzed!.status).toBe("analyzed");
    expect(analyzed!.summary!.totalRows).toBe(5005);
    expect(analyzed!.summary!.validRows).toBe(5003);
    expect(analyzed!.summary!.quarantinedRows).toBe(2);
    expect(analyzed!.summary!.duplicateInFile).toBe(1);
    expect((analyzed!.summary!.flagCounts as Record<string, number>).invalid_phone).toBe(1);
    expect((analyzed!.summary!.flagCounts as Record<string, number>).unknown_lga).toBe(1);
    expect(await Member.countDocuments()).toBe(0); // nothing written before confirmation

    await confirmJob(job._id, { name: "test" }, "skip_existing");
    await runAll(job._id, "commit");
    const done = await ImportJob.findById(job._id).lean();
    expect(done!.status).toBe("completed");
    expect(done!.result!.inserted).toBe(5003);
    expect(await Member.countDocuments()).toBe(5003);
    expect(await ImportStagingRow.countDocuments({ jobId: job._id })).toBe(0);
    expect(await ImportHistory.countDocuments({ jobId: job._id })).toBe(1);

    const fixed = await Member.findOne({ memberId: "APC240110005002" }).lean();
    expect(fixed!.phone).toBe("08031234567");
    expect((fixed!.source as { raw?: Record<string, string> }).raw?.home_phone).toBe("008031234567");
    // the first occurrence wins; the duplicate is preserved in quarantine
    expect((await Member.findOne({ memberId: "APC240110000010" }).lean())!.lastName).toBe("PERSON10");
    const q = await ImportRowError.find({ jobId: job._id }).lean();
    expect(q.map((x) => x.issues[0]).sort()).toEqual(["duplicate_member_id_in_file", "missing_member_id"]);
  });

  it("is idempotent: resuming in small slices and re-importing never duplicates", async () => {
    const file = writeCsv("b.csv", Array.from({ length: 7000 }, (_, i) => row(i))); // 5000 overlap with file a
    const job = await createJob(file);
    // tiny time budget forces many resumable slices
    await runAll(job._id, "analyze", 1);
    const analyzed = await ImportJob.findById(job._id).lean();
    expect(analyzed!.summary!.validRows).toBe(7000);
    expect(analyzed!.summary!.duplicateInFile).toBe(0);
    expect(analyzed!.summary!.existingInDb).toBe(5003); // rows 0–4999 and 5001–5003 came from file a
    await confirmJob(job._id, { name: "test" }, "skip_existing");
    await runAll(job._id, "commit", 1);
    expect(await Member.countDocuments()).toBe(7000);
    const done = await ImportJob.findById(job._id).lean();
    expect(done!.result!.inserted).toBe(1997);
    expect(done!.result!.skippedExisting).toBe(5003);
  });

  it("update_source refreshes imported fields but preserves administrator corrections", async () => {
    await Member.updateOne({ memberId: "APC240110000001" }, { $set: { lastName: "CORRECTED", correctedFields: ["lastName"] } });
    const file = writeCsv("c.csv", [row(1, { last_name: "FROMFILE", middle_name: "NEWMIDDLE" }), row(2, { last_name: "UPDATED" })]);
    const job = await createJob(file);
    await runAll(job._id, "analyze");
    await confirmJob(job._id, { name: "test" }, "update_source");
    await runAll(job._id, "commit");
    const m1 = await Member.findOne({ memberId: "APC240110000001" }).lean();
    expect(m1!.lastName).toBe("CORRECTED");
    expect(m1!.middleName).toBe("NEWMIDDLE");
    expect((await Member.findOne({ memberId: "APC240110000002" }).lean())!.lastName).toBe("UPDATED");
  });

  it("computes analytics and flags shared phones from real records", async () => {
    await Member.updateOne({ memberId: "APC240110000003" }, { $set: { phone: "08031000004" } }); // same as row 4
    const r = await scanDuplicates();
    expect(r.sharedPhone).toBe(2);
    const s = await computeStats();
    expect(s.totals.members).toBe(7000);
    expect(s.byLga.find((l) => l.lga === "AGEGE")!.count).toBe(6999); // one record kept its unrecognised LGA
    expect(s.duplicates.sharedPhoneGroups).toBe(1);
  });
});
