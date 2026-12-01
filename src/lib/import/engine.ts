/**
 * Import engine — a two-phase, resumable, idempotent pipeline.
 *
 *   1. ANALYZE   stream the file → normalise/validate each row →
 *                valid rows go to `importstagingrows`, unusable rows are
 *                quarantined in `importrowerrors` (never dropped).
 *                In-file duplicate member IDs are caught by a unique index
 *                on (jobId, memberId). A summary is computed from staging.
 *   2. CONFIRM   an administrator reviews the summary and confirms.
 *   3. COMMIT    staged rows are written to `members` with bulkWrite upserts
 *                keyed on memberId, in row order, with a checkpoint after
 *                every batch.
 *
 * Both phases run in time-boxed slices (`timeBudgetMs`), so the same code
 * serves a long-running CLI process and short serverless invocations. Every
 * write is idempotent (upserts keyed by jobId+row or memberId), so a slice
 * that dies mid-batch can simply be re-run from the last checkpoint.
 */
import crypto from "node:crypto";
import mongoose, { Types } from "mongoose";
import { ImportHistory, ImportJob, ImportRowError, ImportStagingRow, ImportUploadChunk, Member, type ImportJobDoc, type ImportPolicy } from "@/lib/models";
import { applyMapping, MEMBER_FIELDS, normalizeRow, type MemberField, type NormalizedMember } from "./normalize";
import { streamRows, type StoredFile, type FileType } from "./readers";

export const ANALYZE_BATCH = 2000;
export const COMMIT_BATCH = 1000;
const LOCK_GRACE_MS = 90_000;

export type SliceResult = { done: boolean; status: string; processed: number };

export class ImportError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}

function storedFile(job: ImportJobDoc): StoredFile {
  const st = job.storage!;
  return st.kind === "local"
    ? { kind: "local", localPath: st.localPath! }
    : { kind: "chunks", jobId: job._id };
}

// ─── locking ───────────────────────────────────────────────────────────────

async function acquireLock(jobId: Types.ObjectId | string, owner: string, ms: number): Promise<ImportJobDoc | null> {
  const now = new Date();
  return ImportJob.findOneAndUpdate(
    {
      _id: jobId,
      $or: [{ "lock.expiresAt": { $exists: false } }, { "lock.expiresAt": null }, { "lock.expiresAt": { $lt: now } }, { "lock.owner": owner }],
    },
    { $set: { "lock.owner": owner, "lock.expiresAt": new Date(now.getTime() + ms + LOCK_GRACE_MS) } },
    { returnDocument: "after" },
  ).lean<ImportJobDoc>();
}

async function releaseLock(jobId: Types.ObjectId | string, owner: string) {
  await ImportJob.updateOne({ _id: jobId, "lock.owner": owner }, { $unset: { lock: 1 } });
}

async function extendLock(jobId: Types.ObjectId | string, owner: string, ms: number) {
  await ImportJob.updateOne({ _id: jobId, "lock.owner": owner }, { $set: { "lock.expiresAt": new Date(Date.now() + ms + LOCK_GRACE_MS) } });
}

// ─── analyze ───────────────────────────────────────────────────────────────

type StagingInsert = { jobId: Types.ObjectId; row: number; memberId: string; doc: NormalizedMember; rawChanged?: Record<string, string | null> };

async function writeQuarantine(job: ImportJobDoc, items: { row: number; memberId: string | null; issues: string[]; raw: Record<string, unknown> }[]) {
  if (!items.length) return;
  await ImportRowError.bulkWrite(
    items.map((q) => ({
      updateOne: {
        filter: { jobId: job._id, row: q.row },
        update: { $setOnInsert: { jobId: job._id, fileName: job.fileName, row: q.row, memberId: q.memberId ?? undefined, issues: q.issues, raw: q.raw, status: "open", createdAt: new Date() } },
        upsert: true,
      },
    })),
    { ordered: false },
  );
}

async function flushAnalyzeBatch(job: ImportJobDoc, staged: StagingInsert[], quarantine: Parameters<typeof writeQuarantine>[1], sourceRaw: Map<number, Record<string, unknown>>) {
  if (staged.length) {
    // Mark records that already exist in the database (for the summary only;
    // the commit phase re-checks atomically through upserts).
    const existing = new Set(
      (await Member.find({ memberId: { $in: staged.map((s) => s.memberId) } }, { memberId: 1, _id: 0 }).lean<{ memberId: string }[]>()).map((m) => m.memberId),
    );
    const docs = staged.map((s) => ({ ...s, existing: existing.has(s.memberId), createdAt: new Date() }));
    try {
      await ImportStagingRow.collection.insertMany(docs, { ordered: false });
    } catch (err) {
      const writeErrors = extractWriteErrors(err);
      // An empty list is NOT "all duplicates": a dropped connection reports no
      // per-row errors, and swallowing it would silently skip the whole batch.
      if (!writeErrors?.length) throw err;
      const dupIdx = writeErrors.filter((e) => e.code === 11000).map((e) => e.index);
      if (dupIdx.length !== writeErrors.length) throw err;
      // A duplicate key is either (a) the same row re-staged after a resume —
      // harmless — or (b) a second row in the file with an already-seen ID.
      const dups = dupIdx.map((i) => docs[i]);
      const firstSeen = new Map(
        (await ImportStagingRow.find({ jobId: job._id, memberId: { $in: dups.map((d) => d.memberId) } }, { memberId: 1, row: 1 }).lean<{ memberId: string; row: number }[]>()).map((r) => [r.memberId, r.row]),
      );
      for (const d of dups) {
        const first = firstSeen.get(d.memberId);
        if (first !== undefined && first !== d.row) {
          quarantine.push({ row: d.row, memberId: d.memberId, issues: ["duplicate_member_id_in_file"], raw: { ...sourceRaw.get(d.row), _firstSeenAtRow: first } });
        }
      }
    }
  }
  await writeQuarantine(job, quarantine);
}

function extractWriteErrors(err: unknown): { index: number; code: number }[] | null {
  const e = err as { writeErrors?: unknown; result?: { getWriteErrors?: () => unknown[] } };
  let list: unknown[] | undefined;
  if (Array.isArray(e?.writeErrors)) list = e.writeErrors;
  else if (e?.writeErrors && typeof e.writeErrors === "object") list = [e.writeErrors];
  if (!list) return null;
  return list.map((w) => {
    const x = w as { index?: number; code?: number; err?: { index: number; code: number } };
    return { index: x.index ?? x.err?.index ?? -1, code: x.code ?? x.err?.code ?? 0 };
  });
}

export async function analyzeSlice(jobId: string | Types.ObjectId, opts: { owner: string; timeBudgetMs: number; onProgress?: (rows: number) => void }): Promise<SliceResult> {
  const job = await acquireLock(jobId, opts.owner, opts.timeBudgetMs);
  if (!job) throw new ImportError("Another process is already working on this import.", "locked");
  try {
    if (!["uploaded", "analyzing"].includes(job.status)) return { done: true, status: job.status, processed: 0 };
    const mapping = job.mapping as Partial<Record<MemberField, string>>;
    if (!mapping.member_id) throw new ImportError("The member ID column must be mapped before analysis.", "mapping");

    const started = Date.now();
    await ImportJob.updateOne(
      { _id: job._id },
      { $set: { status: "analyzing", "progress.updatedAt": new Date(), ...(job.progress?.startedAt ? {} : { "progress.startedAt": new Date() }) } },
    );

    const stream = streamRows(storedFile(job), job.fileType as FileType, job.progress?.checkpointRow ?? 0);
    let staged: StagingInsert[] = [];
    let quarantine: Parameters<typeof writeQuarantine>[1] = [];
    let sourceRaw = new Map<number, Record<string, unknown>>();
    let lastRow = job.progress?.checkpointRow ?? 0;
    let processed = 0;
    const now = new Date();

    const flush = async () => {
      const rows = [...staged.map((x) => x.row), ...quarantine.map((x) => x.row)];
      await flushAnalyzeBatch(job, staged, quarantine, sourceRaw);
      // Never move the checkpoint past rows that are not really in the database.
      if (rows.length) {
        const range = { jobId: job._id, row: { $gte: rows.reduce((a, b) => Math.min(a, b)), $lte: rows.reduce((a, b) => Math.max(a, b)) } };
        const [inStaging, inQuarantine] = await Promise.all([ImportStagingRow.countDocuments(range), ImportRowError.countDocuments(range)]);
        if (inStaging + inQuarantine !== rows.length) throw new Error(`Batch incomplete: ${inStaging + inQuarantine} of ${rows.length} rows stored (rows ${range.row.$gte}-${range.row.$lte})`);
      }
      await ImportJob.updateOne(
        { _id: job._id },
        { $set: { "progress.checkpointRow": lastRow, "progress.updatedAt": new Date() }, $inc: { "progress.rowsRead": staged.length + quarantine.filter((q) => !q.issues.includes("duplicate_member_id_in_file")).length } },
      );
      staged = [];
      quarantine = [];
      sourceRaw = new Map();
    };

    for await (const { row, record } of stream.rows) {
      const raw = applyMapping(record, mapping);
      const res = normalizeRow(raw, now);
      if (res.ok) {
        const rawChanged = Object.keys(res.rawChanged).length ? (res.rawChanged as Record<string, string | null>) : undefined;
        staged.push({ jobId: job._id, row, memberId: res.member.memberId, doc: res.member, rawChanged });
        sourceRaw.set(row, res.raw);
      } else {
        quarantine.push({ row, memberId: res.memberId, issues: res.errors, raw: res.raw });
      }
      lastRow = row;
      processed++;
      if (staged.length + quarantine.length >= ANALYZE_BATCH) {
        await flush();
        opts.onProgress?.(processed);
        if (Date.now() - started > opts.timeBudgetMs) {
          await stream.rows.return(undefined);
          await extendLock(job._id, opts.owner, 0);
          return { done: false, status: "analyzing", processed };
        }
        await extendLock(job._id, opts.owner, opts.timeBudgetMs);
      }
    }
    await flush();
    opts.onProgress?.(processed);

    const headers = await stream.headers;
    const summary = await computeSummary(job._id);
    await ImportJob.updateOne({ _id: job._id }, { $set: { status: "analyzed", summary, headers, "progress.updatedAt": new Date() } });
    return { done: true, status: "analyzed", processed };
  } finally {
    await releaseLock(jobId, opts.owner);
  }
}

export async function computeSummary(jobId: Types.ObjectId) {
  const [agg] = await ImportStagingRow.aggregate<{
    total: { n: number }[];
    existing: { n: number }[];
    warning: { n: number }[];
    complete: { n: number }[];
    flags: { _id: string; n: number }[];
  }>([
    { $match: { jobId } },
    {
      $facet: {
        total: [{ $count: "n" }],
        existing: [{ $match: { existing: true } }, { $count: "n" }],
        warning: [{ $match: { "doc.quality.severity": "warning" } }, { $count: "n" }],
        complete: [{ $match: { "doc.quality.isComplete": true } }, { $count: "n" }],
        flags: [{ $unwind: "$doc.quality.flags" }, { $group: { _id: "$doc.quality.flags", n: { $sum: 1 } } }],
      },
    },
  ]).allowDiskUse(true);
  const quarantine = await ImportRowError.aggregate<{ _id: string; n: number }>([{ $match: { jobId } }, { $unwind: "$issues" }, { $group: { _id: "$issues", n: { $sum: 1 } } }]);
  const quarantinedRows = await ImportRowError.countDocuments({ jobId });
  const n = (x: { n: number }[]) => x[0]?.n ?? 0;
  const flagCounts: Record<string, number> = {};
  for (const f of agg.flags) flagCounts[f._id] = f.n;
  for (const q of quarantine) flagCounts[q._id] = (flagCounts[q._id] ?? 0) + q.n;
  const validRows = n(agg.total);
  const existingInDb = n(agg.existing);
  const missingCounts: Record<string, number> = {
    first_name: flagCounts.missing_first_name ?? 0,
    middle_name: flagCounts.missing_middle_name ?? 0,
    last_name: flagCounts.missing_last_name ?? 0,
    home_phone: flagCounts.missing_phone ?? 0,
    state: flagCounts.missing_state ?? 0,
    lga: flagCounts.missing_lga ?? 0,
    ward: flagCounts.missing_ward ?? 0,
    registration_date: flagCounts.missing_registration_date ?? 0,
    member_id: flagCounts.missing_member_id ?? 0,
  };
  return {
    totalRows: validRows + quarantinedRows,
    validRows,
    quarantinedRows,
    warningRows: n(agg.warning),
    completeRows: n(agg.complete),
    duplicateInFile: flagCounts.duplicate_member_id_in_file ?? 0,
    existingInDb,
    newRecords: validRows - existingInDb,
    flagCounts,
    missingCounts,
  };
}

// ─── confirm & commit ──────────────────────────────────────────────────────

export async function confirmJob(jobId: string | Types.ObjectId, actor: { id?: Types.ObjectId | string; name?: string }, policy: ImportPolicy) {
  const res = await ImportJob.findOneAndUpdate(
    { _id: jobId, status: "analyzed" },
    { $set: { status: "committing", policy, confirmedBy: actor.id, confirmedAt: new Date(), "progress.commitStartedAt": new Date() } },
    { returnDocument: "after" },
  );
  if (!res) throw new ImportError("Only analysed imports awaiting confirmation can be confirmed.", "state");
  return res;
}

const IMPORTED_FIELDS = ["firstName", "middleName", "lastName", "fullName", "phone", "state", "lga", "lgaCode", "ward", "wardCode", "registrationDate", "searchTokens", "personKey", "quality"] as const;
// corrections to these fields also protect the derived fields
const DERIVED: Record<string, string[]> = {
  firstName: ["fullName", "searchTokens", "personKey"],
  middleName: ["fullName", "searchTokens"],
  lastName: ["fullName", "searchTokens", "personKey"],
  phone: ["personKey"],
  lga: ["lgaCode"],
  ward: ["wardCode"],
};

function memberDocFromStaging(s: { row: number; doc: NormalizedMember; rawChanged?: Record<string, string | null> }, jobId: Types.ObjectId, now: Date) {
  const d = s.doc;
  return {
    memberId: d.memberId,
    firstName: d.firstName,
    middleName: d.middleName,
    lastName: d.lastName,
    fullName: d.fullName,
    phone: d.phone,
    state: d.state,
    lga: d.lga,
    lgaCode: d.lgaCode,
    ward: d.ward,
    wardCode: d.wardCode,
    registrationDate: d.registrationDate ? new Date(d.registrationDate) : null,
    searchTokens: d.searchTokens,
    personKey: d.personKey,
    status: "active",
    quality: { flags: d.quality.flags, severity: d.quality.severity, isComplete: d.quality.isComplete, isValid: d.quality.isValid },
    source: { jobId, row: s.row, importedAt: now, ...(s.rawChanged ? { raw: s.rawChanged } : {}) },
  };
}

export async function commitSlice(jobId: string | Types.ObjectId, opts: { owner: string; timeBudgetMs: number; onProgress?: (rows: number) => void }): Promise<SliceResult> {
  const job = await acquireLock(jobId, opts.owner, opts.timeBudgetMs);
  if (!job) throw new ImportError("Another process is already working on this import.", "locked");
  try {
    if (job.status !== "committing") return { done: job.status === "completed", status: job.status, processed: 0 };
    const started = Date.now();
    let checkpoint = job.progress?.commitCheckpointRow ?? 0;
    let processed = 0;
    const policy = job.policy as ImportPolicy;

    while (true) {
      const batch = await ImportStagingRow.find({ jobId: job._id, row: { $gt: checkpoint } })
        .sort({ row: 1 })
        .limit(COMMIT_BATCH)
        .lean<{ row: number; memberId: string; doc: NormalizedMember; rawChanged?: Record<string, string | null> }[]>();
      if (!batch.length) break;
      const now = new Date();
      let protectedById = new Map<string, Set<string>>();
      if (policy === "update_source") {
        const existing = await Member.find({ memberId: { $in: batch.map((b) => b.memberId) }, correctedFields: { $exists: true, $ne: [] } }, { memberId: 1, correctedFields: 1 }).lean<{ memberId: string; correctedFields: string[] }[]>();
        protectedById = new Map(existing.map((e) => [e.memberId, new Set(e.correctedFields.flatMap((f) => [f, ...(DERIVED[f] ?? [])]))]));
      }
      const ops = batch.map((s) => {
        const doc = memberDocFromStaging(s, job._id, now);
        if (policy === "skip_existing") {
          return { updateOne: { filter: { memberId: s.memberId }, update: { $setOnInsert: { ...doc, createdAt: now, updatedAt: now } }, upsert: true } };
        }
        const prot = protectedById.get(s.memberId) ?? new Set<string>();
        const set: Record<string, unknown> = { source: doc.source, updatedAt: now };
        const onInsert: Record<string, unknown> = { memberId: doc.memberId, status: "active", createdAt: now };
        for (const f of IMPORTED_FIELDS) {
          if (prot.has(f)) onInsert[f] = doc[f];
          else set[f] = doc[f];
        }
        return { updateOne: { filter: { memberId: s.memberId }, update: { $set: set, $setOnInsert: onInsert }, upsert: true } };
      });
      // Raw collection writes: the documents were fully validated during analysis.
      const res = await Member.collection.bulkWrite(ops, { ordered: false });
      checkpoint = batch[batch.length - 1].row;
      processed += batch.length;
      await ImportJob.updateOne(
        { _id: job._id },
        {
          $set: { "progress.commitCheckpointRow": checkpoint, "progress.updatedAt": new Date() },
          $inc: {
            "progress.rowsCommitted": batch.length,
            "result.updated": policy === "update_source" ? res.modifiedCount : 0,
          },
        },
      );
      opts.onProgress?.(processed);
      if (Date.now() - started > opts.timeBudgetMs) return { done: false, status: "committing", processed };
      await extendLock(job._id, opts.owner, opts.timeBudgetMs);
    }

    await finalizeJob(job._id);
    return { done: true, status: "completed", processed };
  } finally {
    await releaseLock(jobId, opts.owner);
  }
}

async function finalizeJob(jobId: Types.ObjectId) {
  const job = await ImportJob.findById(jobId).lean<ImportJobDoc>();
  if (!job) return;
  // Exact counts come from the database, not from in-flight counters,
  // so retries can never inflate the report.
  const inserted = await Member.countDocuments({ "source.jobId": jobId, createdAt: { $gte: job.confirmedAt ?? job.createdAt } });
  const valid = job.summary?.validRows ?? 0;
  // Before the checked rows are deleted, prove every one of them became a member.
  const fromThisJob = job.policy === "skip_existing" ? inserted : await Member.countDocuments({ "source.jobId": jobId });
  const stagedCount = await ImportStagingRow.countDocuments({ jobId });
  if (fromThisJob < valid || stagedCount < valid) {
    const [missing] = await ImportStagingRow.aggregate<{ row: number }>([
      { $match: { jobId } },
      { $lookup: { from: Member.collection.name, localField: "memberId", foreignField: "memberId", pipeline: [{ $project: { _id: 1 } }], as: "m" } },
      { $match: { m: { $size: 0 } } },
      { $group: { _id: null, row: { $min: "$row" } } },
    ]).allowDiskUse(true);
    if (missing) {
      await ImportJob.updateOne({ _id: jobId }, { $set: { "progress.commitCheckpointRow": missing.row - 1 } });
      throw new Error(`Some members are missing from row ${missing.row}; the import will continue from there`);
    }
    if (stagedCount < valid) throw new Error(`Only ${stagedCount} of ${valid} checked rows are present; refusing to mark the import complete`);
  }
  const result =
    job.policy === "skip_existing"
      ? { inserted, updated: 0, skippedExisting: Math.max(0, valid - inserted), failed: 0 }
      : { inserted, updated: job.result?.updated ?? 0, skippedExisting: 0, failed: 0 };
  const completedAt = new Date();
  await ImportJob.updateOne({ _id: jobId }, { $set: { status: "completed", completedAt, result } });
  await ImportStagingRow.deleteMany({ jobId });
  await ImportUploadChunk.deleteMany({ jobId });
  await writeHistory({ ...job, status: "completed", completedAt, result } as ImportJobDoc);
}

export async function writeHistory(job: ImportJobDoc) {
  const startedAt = job.progress?.startedAt ?? job.createdAt;
  const finishedAt = job.completedAt ?? new Date();
  const durationMs = finishedAt.getTime() - new Date(startedAt).getTime();
  const rows = job.summary?.totalRows ?? 0;
  await ImportHistory.updateOne(
    { jobId: job._id },
    {
      $set: {
        jobId: job._id,
        fileName: job.fileName,
        fileHash: job.fileHash,
        fileSize: job.fileSize,
        origin: job.origin,
        policy: job.policy,
        status: job.status,
        actorId: job.createdBy,
        actorName: job.createdByName,
        startedAt,
        finishedAt,
        durationMs,
        rowsPerSecond: durationMs > 0 ? Math.round((rows / durationMs) * 1000) : null,
        summary: job.summary,
        result: job.result,
        error: job.error,
      },
    },
    { upsert: true },
  );
}

export async function cancelJob(jobId: string | Types.ObjectId, reason = "Cancelled by administrator") {
  const job = await ImportJob.findOneAndUpdate(
    { _id: jobId, status: { $in: ["uploading", "uploaded", "analyzing", "analyzed"] } },
    { $set: { status: "cancelled", error: reason, completedAt: new Date() } },
    { returnDocument: "after" },
  ).lean<ImportJobDoc>();
  if (!job) throw new ImportError("This import can no longer be cancelled (it is committing or finished).", "state");
  await ImportStagingRow.deleteMany({ jobId: job._id });
  await ImportUploadChunk.deleteMany({ jobId: job._id });
  await writeHistory(job);
  return job;
}

export async function failJob(jobId: string | Types.ObjectId, error: string) {
  const job = await ImportJob.findByIdAndUpdate(jobId, { $set: { status: "failed", error, completedAt: new Date() } }, { returnDocument: "after" }).lean<ImportJobDoc>();
  if (job) {
    await ImportStagingRow.deleteMany({ jobId: job._id });
  await ImportUploadChunk.deleteMany({ jobId: job._id });
    await writeHistory(job);
  }
}

/** Records a recoverable error without changing state, so the job can be resumed. */
export async function noteJobError(jobId: string | Types.ObjectId, error: string) {
  await ImportJob.updateOne({ _id: jobId }, { $set: { error }, $inc: { retries: 1 } });
}

export function sha256Stream() {
  return crypto.createHash("sha256");
}

export function newLockOwner(prefix: string) {
  return `${prefix}:${process.pid}:${new mongoose.Types.ObjectId().toHexString()}`;
}

export { MEMBER_FIELDS };
