import "server-only";
import crypto from "node:crypto";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { env } from "@/lib/env";
import { ImportJob, ImportRowError, ImportUploadChunk, type ImportJobDoc, type ImportPolicy } from "@/lib/models";
import type { CurrentUser } from "@/lib/auth/session";
import { HttpError } from "@/lib/auth/guard";
import { audit, maskPhone } from "@/lib/services/audit";
import { detectFileType, openByteStream, previewFile } from "@/lib/import/readers";
import { analyzeSlice, commitSlice, confirmJob, cancelJob, newLockOwner, noteJobError, ImportError } from "@/lib/import/engine";
import { MEMBER_FIELDS, suggestMapping, applyMapping, normalizeRow, type MemberField } from "@/lib/import/normalize";
import { refreshStats } from "@/lib/services/stats";
import { scanDuplicates } from "@/lib/analytics/compute";

export const CHUNK_SIZE = 4 * 1024 * 1024; // stays under serverless request-body limits
export const SLICE_MS = 20_000;

function oid(id: string) {
  if (!/^[a-f0-9]{24}$/.test(id)) throw new HttpError(404, "Import not found");
  return new Types.ObjectId(id);
}

async function loadJob(id: string): Promise<ImportJobDoc> {
  await connectDB();
  const job = await ImportJob.findById(oid(id)).lean<ImportJobDoc>();
  if (!job) throw new HttpError(404, "Import not found");
  return job;
}

export async function createUploadJob(user: CurrentUser, input: { fileName: string; size: number }) {
  const fileName = String(input.fileName ?? "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 200);
  const size = Number(input.size);
  const type = detectFileType(fileName);
  if (!type) throw new HttpError(400, "Only .csv and .xlsx files can be imported.");
  const maxMb = type === "xlsx" ? Math.min(env().IMPORT_XLSX_MAX_MB, env().IMPORT_UPLOAD_MAX_MB) : env().IMPORT_UPLOAD_MAX_MB;
  const maxBytes = maxMb * 1024 * 1024;
  if (!Number.isFinite(size) || size <= 0) throw new HttpError(400, "The file is empty.");
  if (size > maxBytes) throw new HttpError(413, `${type === "xlsx" ? "Excel files" : "Files"} larger than ${maxMb} MB must be imported with the server-side import script (see docs/IMPORT.md).`);
  await connectDB();
  const job = await ImportJob.create({
    fileName,
    fileSize: size,
    fileType: type,
    origin: "web",
    storage: { kind: "chunks", totalChunks: Math.ceil(size / CHUNK_SIZE), chunksReceived: 0, bytesReceived: 0 },
    status: "uploading",
    createdBy: new Types.ObjectId(user.id),
    createdByName: user.name,
  });
  await audit(user, { action: "import.create", targetType: "ImportJob", targetId: job._id.toString(), summary: `Started upload of ${fileName} (${(size / 1048576).toFixed(1)} MB)` });
  return { id: job._id.toString(), chunkSize: CHUNK_SIZE, totalChunks: job.storage!.totalChunks! };
}

export async function putChunk(user: CurrentUser, id: string, index: number, data: Buffer) {
  const job = await loadJob(id);
  if (job.status !== "uploading") throw new HttpError(409, "This upload is already complete.");
  if (String(job.createdBy) !== user.id) throw new HttpError(403, "Only the person who started this upload can send its data.");
  const total = job.storage!.totalChunks!;
  if (!Number.isInteger(index) || index < 0 || index >= total) throw new HttpError(400, "Invalid chunk index");
  if (data.length === 0 || data.length > CHUNK_SIZE) throw new HttpError(400, "Invalid chunk size");
  await ImportUploadChunk.updateOne({ jobId: job._id, index }, { $set: { data, size: data.length, createdAt: new Date() } }, { upsert: true });
  const received = await ImportUploadChunk.countDocuments({ jobId: job._id });
  await ImportJob.updateOne({ _id: job._id }, { $set: { "storage.chunksReceived": received } });
  return { received, total };
}

export async function completeUpload(user: CurrentUser, id: string, allowReimport = false) {
  const job = await loadJob(id);
  if (job.status !== "uploading") throw new HttpError(409, "This upload is already complete.");
  if (String(job.createdBy) !== user.id) throw new HttpError(403, "Only the person who started this upload can complete it.");
  const agg = await ImportUploadChunk.aggregate<{ n: number; bytes: number; maxIndex: number }>([
    { $match: { jobId: job._id } },
    { $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: "$size" }, maxIndex: { $max: "$index" } } },
  ]);
  const a = agg[0];
  if (!a || a.n !== job.storage!.totalChunks || a.bytes !== job.fileSize) throw new HttpError(400, "The upload is incomplete. Please retry the upload.");

  // checksum identifies re-uploads of the same file
  const hash = crypto.createHash("sha256");
  for await (const chunk of openByteStream({ kind: "chunks", jobId: job._id })) hash.update(chunk as Buffer);
  const fileHash = hash.digest("hex");
  const done = await ImportJob.findOne({ fileHash, status: "completed", _id: { $ne: job._id } }, { fileName: 1, completedAt: 1 }).lean();
  if (done && !allowReimport) {
    await ImportJob.updateOne({ _id: job._id }, { $set: { fileHash } });
    throw Object.assign(new HttpError(409, `This exact file was already imported on ${done.completedAt?.toISOString().slice(0, 10)} (${done.fileName}). Re-importing will not create duplicates, but tick “import again” if you intend it.`), { code: "duplicate_file" });
  }
  const active = await ImportJob.findOne({ fileHash, status: { $in: ["uploaded", "analyzing", "analyzed", "committing"] }, _id: { $ne: job._id } }, { _id: 1 }).lean();
  if (active) throw new HttpError(409, `The same file is already being processed in import ${active._id}. Open it from Import History.`);

  let preview;
  try {
    preview = await previewFile({ kind: "chunks", jobId: job._id }, job.fileType as "csv" | "xlsx", 10);
  } catch {
    await ImportJob.updateOne({ _id: job._id }, { $set: { status: "failed", error: "The file could not be read. Is it a valid CSV or Excel workbook?", fileHash } });
    throw new HttpError(422, "The file could not be read. Check that it is a valid CSV or .xlsx workbook.");
  }
  if (!preview.headers.length) throw new HttpError(422, "No header row was found in the file.");
  const mapping = suggestMapping(preview.headers);
  await ImportJob.updateOne({ _id: job._id }, { $set: { status: "uploaded", fileHash, headers: preview.headers, mapping } });
  await audit(user, { action: "import.upload", targetType: "ImportJob", targetId: id, summary: `Uploaded ${job.fileName}` });
  return { id };
}

export async function saveMapping(user: CurrentUser, id: string, mapping: Record<string, string>) {
  const job = await loadJob(id);
  if (job.status !== "uploaded") throw new HttpError(409, "Column mapping can only be changed before analysis starts.");
  const clean: Partial<Record<MemberField, string>> = {};
  for (const f of MEMBER_FIELDS) {
    const v = mapping?.[f];
    if (v) {
      if (!job.headers.includes(v)) throw new HttpError(400, `Unknown column “${v}”`);
      clean[f] = v;
    }
  }
  if (!clean.member_id) throw new HttpError(400, "Map the member ID column — it is required to identify records.");
  await ImportJob.updateOne({ _id: job._id }, { $set: { mapping: clean } });
  await audit(user, { action: "import.mapping", targetType: "ImportJob", targetId: id, summary: "Saved column mapping", metadata: { mapping: clean } });
}

export async function previewMapped(user: CurrentUser, id: string) {
  const job = await loadJob(id);
  if (!["uploaded", "analyzing", "analyzed"].includes(job.status) || job.storage?.kind !== "chunks") return [];
  const { rows } = await previewFile({ kind: "chunks", jobId: job._id }, job.fileType as "csv" | "xlsx", 10);
  const withPhone = user.permissions.includes("members.read_phone");
  return rows.map(({ row, record }) => {
    const raw = applyMapping(record, job.mapping as Partial<Record<MemberField, string>>);
    const res = normalizeRow(raw);
    const m = res.ok ? res.member : null;
    return {
      row,
      ok: res.ok,
      issues: res.ok ? res.member.quality.flags : res.errors,
      memberId: m?.memberId ?? (res.ok ? null : res.memberId),
      name: m?.fullName ?? null,
      phone: m?.phone ? (withPhone ? m.phone : maskPhone(m.phone)) : null,
      lga: m?.lga ?? null,
      ward: m?.ward ?? null,
      registrationDate: m?.registrationDate?.toISOString() ?? null,
    };
  });
}

export async function runSlice(user: CurrentUser, id: string) {
  const job = await loadJob(id);
  const owner = newLockOwner(`web:${user.id}`);
  try {
    if (job.status === "uploaded" || job.status === "analyzing") {
      if (!(job.mapping as Record<string, string>)?.member_id) throw new HttpError(400, "Save the column mapping first.");
      if (job.status === "uploaded") await audit(user, { action: "import.analyze", targetType: "ImportJob", targetId: id, summary: `Started validation of ${job.fileName}` });
      return await analyzeSlice(job._id, { owner, timeBudgetMs: SLICE_MS });
    }
    if (job.status === "committing") {
      if (!user.permissions.includes("imports.commit")) throw new HttpError(403, "You do not have permission to commit imports.");
      const r = await commitSlice(job._id, { owner, timeBudgetMs: SLICE_MS });
      if (r.done) {
        const fresh = await loadJob(id);
        await audit(user, {
          action: "import.complete",
          targetType: "ImportJob",
          targetId: id,
          summary: `${job.fileName}: ${fresh.result?.inserted ?? 0} inserted, ${fresh.result?.updated ?? 0} updated, ${fresh.summary?.quarantinedRows ?? 0} quarantined`,
        });
      }
      return r;
    }
    return { done: true, status: job.status, processed: 0 };
  } catch (e) {
    if (e instanceof ImportError && e.code === "locked") throw new HttpError(409, e.message);
    if (e instanceof ImportError) throw new HttpError(400, e.message);
    if (e instanceof HttpError) throw e;
    await noteJobError(job._id, e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** After a commit: flag duplicates across the whole register and refresh analytics. */
export async function postCommitRefresh(user: CurrentUser, id: string) {
  const job = await loadJob(id);
  if (job.status !== "completed") throw new HttpError(409, "The import has not completed.");
  await scanDuplicates();
  const s = await refreshStats();
  await audit(user, { action: "stats.refresh", summary: `Analytics refreshed after import ${job.fileName}` });
  return { members: s.data.totals.members };
}

export async function confirmImport(user: CurrentUser, id: string, policy: ImportPolicy) {
  const job = await loadJob(id);
  if (job.status !== "analyzed") throw new HttpError(409, "Only analysed imports can be confirmed.");
  if (policy !== "skip_existing" && policy !== "update_source") throw new HttpError(400, "Unknown import policy");
  await confirmJob(job._id, { id: user.id, name: user.name }, policy);
  await audit(user, { action: "import.confirm", targetType: "ImportJob", targetId: id, summary: `Confirmed ${job.fileName} (${job.summary?.validRows ?? 0} rows, policy ${policy})` });
}

export async function cancelImport(user: CurrentUser, id: string) {
  const job = await loadJob(id);
  if (String(job.createdBy) !== user.id && !user.permissions.includes("imports.commit")) throw new HttpError(403, "You cannot cancel this import.");
  try {
    await cancelJob(job._id, `Cancelled by ${user.name}`);
  } catch (e) {
    if (e instanceof ImportError) throw new HttpError(409, e.message);
    throw e;
  }
  await audit(user, { action: "import.cancel", targetType: "ImportJob", targetId: id, summary: `Cancelled ${job.fileName}` });
}

export function jobView(job: ImportJobDoc) {
  return {
    id: job._id.toString(),
    fileName: job.fileName,
    fileSize: job.fileSize ?? 0,
    fileType: job.fileType,
    origin: job.origin,
    status: job.status,
    policy: job.policy,
    headers: job.headers ?? [],
    mapping: (job.mapping ?? {}) as Record<string, string>,
    progress: {
      rowsRead: job.progress?.rowsRead ?? 0,
      rowsCommitted: job.progress?.rowsCommitted ?? 0,
      checkpointRow: job.progress?.checkpointRow ?? 0,
      updatedAt: job.progress?.updatedAt?.toISOString() ?? null,
    },
    upload: { received: job.storage?.chunksReceived ?? 0, total: job.storage?.totalChunks ?? 0 },
    summary: job.summary
      ? {
          totalRows: job.summary.totalRows,
          validRows: job.summary.validRows,
          quarantinedRows: job.summary.quarantinedRows,
          warningRows: job.summary.warningRows,
          completeRows: job.summary.completeRows,
          duplicateInFile: job.summary.duplicateInFile,
          existingInDb: job.summary.existingInDb,
          newRecords: job.summary.newRecords,
          flagCounts: (job.summary.flagCounts ?? {}) as Record<string, number>,
          missingCounts: (job.summary.missingCounts ?? {}) as Record<string, number>,
        }
      : null,
    result: job.result ? { inserted: job.result.inserted, updated: job.result.updated, skippedExisting: job.result.skippedExisting } : null,
    createdByName: job.createdByName ?? null,
    createdAt: job.createdAt.toISOString(),
    confirmedAt: job.confirmedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
    error: job.error ?? null,
    retries: job.retries ?? 0,
  };
}
export type JobView = ReturnType<typeof jobView>;

export async function getJobView(id: string) {
  return jobView(await loadJob(id));
}

export async function quarantineCount(id: string) {
  await connectDB();
  return ImportRowError.countDocuments({ jobId: oid(id) });
}
