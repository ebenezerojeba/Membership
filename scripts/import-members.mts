/**
 * Server-side import of a large membership file (the initial 900k-row
 * register, or any later CSV/XLSX). Runs the same engine as the web import:
 * analyse → summary → confirmation → batched commit. Safe to interrupt and
 * re-run: the job resumes from its last checkpoint and never duplicates
 * records (upserts keyed on member ID).
 *
 *   npm run data:import -- --file "APC Members Register.xlsx"
 *   npm run data:import -- --file new.csv --policy update_source --yes
 *
 * Options
 *   --file <path>            CSV or XLSX file (kept outside /public, never uploaded to hosting)
 *   --policy <p>             skip_existing (default) | update_source
 *   --yes                    confirm without prompting (for unattended runs)
 *   --allow-reimport         permit importing a file whose exact contents were already imported
 *   --analyze-only           stop after the validation summary
 *   --errors-out <path>      where to write the quarantine report (default: reports/output/)
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { loadEnv, arg, flag, shutdown, fmt } from "./_bootstrap";
await loadEnv();

const { connectDB } = await import("@/lib/db/connect");
const { ImportJob, ImportRowError, AuditLog } = await import("@/lib/models");
const { previewFile, detectFileType } = await import("@/lib/import/readers");
const { suggestMapping, MEMBER_FIELDS, QUALITY_FLAG_LABELS } = await import("@/lib/import/normalize");
const { analyzeSlice, commitSlice, confirmJob, newLockOwner, noteJobError } = await import("@/lib/import/engine");
const { refreshStatsSnapshot, scanDuplicates } = await import("@/lib/analytics/compute");
const { seedReferenceData } = await import("@/lib/services/seed");

const file = arg("file");
const policy = (arg("policy") ?? "skip_existing") as "skip_existing" | "update_source";
if (!file || !fs.existsSync(file)) {
  console.error("Usage: npm run data:import -- --file <path to .csv or .xlsx>");
  await shutdown(1);
}
if (!["skip_existing", "update_source"].includes(policy)) {
  console.error("--policy must be skip_existing or update_source");
  await shutdown(1);
}
const fileType = detectFileType(file!);
if (!fileType) {
  console.error("Only .csv and .xlsx files are supported.");
  await shutdown(1);
}
const absPath = path.resolve(file!);
const fileName = path.basename(absPath);
const size = fs.statSync(absPath).size;

console.log(`\n  APC Lagos Membership — server-side import`);
console.log(`  File: ${fileName} (${(size / 1048576).toFixed(1)} MB)`);
process.stdout.write("  Computing checksum… ");
const hash = crypto.createHash("sha256");
await new Promise<void>((res, rej) => fs.createReadStream(absPath).on("data", (d) => hash.update(d)).on("end", () => res()).on("error", rej));
const fileHash = hash.digest("hex");
console.log(fileHash.slice(0, 16) + "…");

await connectDB();
await seedReferenceData();

// Prevent duplicate imports; resume interrupted ones.
const completed = await ImportJob.findOne({ fileHash, status: "completed" }).lean();
if (completed && !flag("allow-reimport")) {
  console.error(`\n  This exact file was already imported on ${completed.completedAt?.toISOString()} (job ${completed._id}).`);
  console.error("  Re-run with --allow-reimport if you really intend to process it again (existing records are still never duplicated).");
  await shutdown(2);
}
let job = await ImportJob.findOne({ fileHash, status: { $in: ["uploaded", "analyzing", "analyzed", "committing"] } });
if (job) {
  console.log(`  Resuming interrupted job ${job._id} (status: ${job.status}).`);
  if (job.storage.localPath !== absPath) {
    job.storage.localPath = absPath;
    await job.save();
  }
} else {
  const preview = await previewFile({ kind: "local", localPath: absPath }, fileType!, 5);
  const mapping = suggestMapping(preview.headers);
  console.log(`  Headers: ${preview.headers.join(", ")}`);
  for (const f of MEMBER_FIELDS) console.log(`    ${f.padEnd(18)} ← ${mapping[f] ?? "(not found)"}`);
  if (!mapping.member_id) {
    console.error("\n  Could not find a member ID column. Rename the header to member_id and retry.");
    await shutdown(1);
  }
  job = await ImportJob.create({
    fileName,
    fileHash,
    fileSize: size,
    fileType,
    origin: "cli",
    storage: { kind: "local", localPath: absPath },
    headers: preview.headers,
    mapping,
    policy,
    status: "uploaded",
    createdByName: "system:cli",
  });
  await AuditLog.create({ action: "import.create", actorEmail: "system:cli", targetType: "ImportJob", targetId: job._id.toString(), summary: `CLI import created for ${fileName}` });
}

const owner = newLockOwner("cli");
const t0 = Date.now();
const progress = (label: string) => (n: number) => {
  const secs = (Date.now() - t0) / 1000;
  process.stdout.write(`\r  ${label}: ${fmt(n)} rows · ${secs.toFixed(0)}s · ${fmt(Math.round(n / Math.max(secs, 0.001)))} rows/s   `);
};

async function runSlices(kind: "analyze" | "commit") {
  let total = 0;
  for (let attempt = 0; ; ) {
    try {
      const fn = kind === "analyze" ? analyzeSlice : commitSlice;
      const r = await fn(job!._id, { owner, timeBudgetMs: 10 * 60_000, onProgress: (n) => progress(kind === "analyze" ? "Validating" : "Committing")(total + n) });
      total += r.processed;
      if (r.done) return r;
    } catch (err) {
      attempt++;
      const msg = err instanceof Error ? err.message : String(err);
      await noteJobError(job!._id, msg);
      if (attempt > 5) throw err;
      console.error(`\n  Transient error (${msg}); retrying from checkpoint in ${attempt * 2}s…`);
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
}

if (["uploaded", "analyzing"].includes(job.status)) {
  await runSlices("analyze");
  console.log("");
}
job = (await ImportJob.findById(job._id))!;
const s = job.summary!;
console.log(`\n  ── Validation summary ─────────────────────────────`);
console.log(`  Total data rows          ${fmt(s.totalRows)}`);
console.log(`  Importable rows          ${fmt(s.validRows)}`);
console.log(`    complete               ${fmt(s.completeRows)}`);
console.log(`    with warnings          ${fmt(s.warningRows)}`);
console.log(`  Quarantined rows         ${fmt(s.quarantinedRows)}  (preserved for review)`);
console.log(`    duplicate IDs in file  ${fmt(s.duplicateInFile)}`);
console.log(`  Already in database      ${fmt(s.existingInDb)}`);
console.log(`  New records              ${fmt(s.newRecords)}`);
const flags = Object.entries((s.flagCounts ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]);
if (flags.length) {
  console.log(`  Quality flags:`);
  for (const [k, n] of flags) console.log(`    ${(QUALITY_FLAG_LABELS[k as keyof typeof QUALITY_FLAG_LABELS] ?? k).padEnd(38)} ${fmt(n)}`);
}

if (flag("analyze-only")) {
  console.log(`\n  Analysis only. Job ${job._id} is waiting for confirmation (web: Admin → Data Import, or re-run this command).`);
  await shutdown(0);
}

if (job.status === "analyzed") {
  const effectivePolicy = policy;
  console.log(`\n  Policy: ${effectivePolicy === "skip_existing" ? "insert new member IDs only; existing records are left untouched" : "insert new records and refresh imported fields of existing ones (administrator corrections are preserved)"}`);
  if (!flag("yes")) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const ans = (await rl.question(`  Type IMPORT to commit ${fmt(s.validRows)} rows: `)).trim();
    rl.close();
    if (ans !== "IMPORT") {
      console.log("  Not confirmed. The analysed job remains available for later confirmation.");
      await shutdown(0);
    }
  }
  await confirmJob(job._id, { name: "system:cli" }, effectivePolicy);
  await AuditLog.create({ action: "import.confirm", actorEmail: "system:cli", targetType: "ImportJob", targetId: job._id.toString(), summary: `Confirmed ${fileName} (${effectivePolicy})` });
}

if ((await ImportJob.findById(job._id))!.status === "committing") {
  await runSlices("commit");
  console.log("");
}

process.stdout.write("\n  Scanning for shared phones and possible duplicate persons… ");
const d = await scanDuplicates();
console.log(`${fmt(d.sharedPhone)} / ${fmt(d.possibleDuplicate)} records flagged`);
process.stdout.write("  Refreshing analytics snapshot… ");
const snap = await refreshStatsSnapshot();
console.log(`done in ${snap.durationMs} ms`);

job = (await ImportJob.findById(job._id))!;
const r = job.result!;
console.log(`\n  ── Final report ───────────────────────────────────`);
console.log(`  Status                   ${job.status}`);
console.log(`  Inserted                 ${fmt(r.inserted)}`);
console.log(`  Updated                  ${fmt(r.updated)}`);
console.log(`  Skipped (already exist)  ${fmt(r.skippedExisting)}`);
console.log(`  Quarantined              ${fmt(s.quarantinedRows)}`);
console.log(`  Members in database      ${fmt(snap.data.totals.members)}`);
console.log(`  Elapsed                  ${((Date.now() - t0) / 1000).toFixed(0)}s`);

const errCount = await ImportRowError.countDocuments({ jobId: job._id });
if (errCount) {
  const outDir = arg("errors-out") ?? "reports/output";
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `import-${job._id}-quarantine.csv`);
  const ws = fs.createWriteStream(out);
  ws.write(["row", "member_id", "issues", ...MEMBER_FIELDS.map((f) => `raw_${f}`)].join(",") + "\n");
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  for await (const e of ImportRowError.find({ jobId: job._id }).sort({ row: 1 }).lean().cursor()) {
    const raw = (e.raw ?? {}) as Record<string, unknown>;
    ws.write([e.row, esc(e.memberId), esc(e.issues.join("; ")), ...MEMBER_FIELDS.map((f) => esc(raw[f]))].join(",") + "\n");
  }
  ws.end();
  console.log(`  Quarantine report        ${out}  (contains personal data — store securely)`);
}
await AuditLog.create({ action: "import.complete", actorEmail: "system:cli", targetType: "ImportJob", targetId: job._id.toString(), summary: `${fileName}: ${r.inserted} inserted, ${r.updated} updated, ${s.quarantinedRows} quarantined` });
console.log("");
await shutdown(0);
