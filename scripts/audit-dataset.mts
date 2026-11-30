/**
 * Phase 1 — dataset audit. Streams a CSV/XLSX register through the same
 * normalisation rules the importer uses and writes an aggregate report.
 * Read-only: the source file is never modified. The report contains no
 * personal data (samples are masked).
 *
 *   npm run data:audit -- --file "APC Members Register.xlsx"
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { loadEnv, arg, fmt } from "./_bootstrap";
await loadEnv();

const { streamRows, detectFileType } = await import("@/lib/import/readers");
const { normalizeRow, suggestMapping, applyMapping, MEMBER_FIELDS, QUALITY_FLAG_LABELS, QUALITY_FLAGS, normalizePhone } = await import("@/lib/import/normalize");
const { LGAS, WARDS_BY_LGA } = await import("@/lib/geo/reference");

const file = arg("file") ?? (fs.existsSync("APC_Members_Register.csv") ? "APC_Members_Register.csv" : "APC Members Register.xlsx");
const outDir = arg("out") ?? "docs/data-audit";
const type = detectFileType(file);
if (!type || !fs.existsSync(file)) {
  console.error(`File not found or unsupported: ${file}`);
  process.exit(1);
}

const t0 = Date.now();
const stat = fs.statSync(file);
const hash = crypto.createHash("sha256");
await new Promise<void>((res, rej) => fs.createReadStream(file).on("data", (d) => hash.update(d)).on("end", () => res()).on("error", rej));
const fileHash = hash.digest("hex");

const stream = streamRows({ kind: "local", localPath: path.resolve(file) }, type);
let mapping: Partial<Record<(typeof MEMBER_FIELDS)[number], string>> | null = null;
const now = new Date();

let rows = 0, valid = 0, quarantined = 0, complete = 0, warning = 0;
const missing: Record<string, number> = Object.fromEntries(MEMBER_FIELDS.map((f) => [f, 0]));
const cellTypes: Record<string, Record<string, number>> = Object.fromEntries(MEMBER_FIELDS.map((f) => [f, {}]));
const flags: Record<string, number> = {};
const errors: Record<string, number> = {};
const ids = new Map<string, number>();
const recordHashes = new Set<string>();
let dupIdRows = 0, dupRecordRows = 0;
const phones = new Map<string, number>();
const persons = new Map<string, number>();
const states: Record<string, number> = {};
const lgas: Record<string, number> = {};
const wardCounts: Record<string, number> = {};
const rawLgaVariants = new Map<string, Set<string>>();
const rawWardVariants = new Map<string, Set<string>>();
const months: Record<string, number> = {};
let minDate: string | null = null, maxDate: string | null = null;
const phoneClasses: Record<string, number> = {};
const idPatterns: Record<string, number> = {};

for await (const { record } of stream.rows) {
  if (!mapping) {
    mapping = suggestMapping(await stream.headers);
  }
  rows++;
  const raw = applyMapping(record, mapping);
  for (const f of MEMBER_FIELDS) {
    const v = raw[f];
    const t = v === null || v === undefined || v === "" ? "empty" : v instanceof Date ? "date" : typeof v === "object" ? "formula/rich" : typeof v;
    cellTypes[f][t] = (cellTypes[f][t] ?? 0) + 1;
    if (t === "empty" || (typeof v === "string" && !v.trim())) missing[f]++;
  }
  const res = normalizeRow(raw, now);
  const rh = crypto.createHash("md5").update(JSON.stringify(MEMBER_FIELDS.map((f) => (raw[f] instanceof Date ? (raw[f] as Date).toISOString() : String(raw[f] ?? "").trim().toUpperCase())))).digest("base64");
  if (recordHashes.has(rh)) dupRecordRows++;
  else recordHashes.add(rh);
  const ph = normalizePhone(raw.home_phone === null || raw.home_phone === undefined ? null : String(raw.home_phone));
  phoneClasses[ph.flag ?? "valid"] = (phoneClasses[ph.flag ?? "valid"] ?? 0) + 1;
  if (!res.ok) {
    quarantined++;
    for (const e of res.errors) errors[e] = (errors[e] ?? 0) + 1;
    continue;
  }
  const m = res.member;
  const pat = m.memberId.replace(/[A-Z]/g, "A").replace(/\d/g, "9");
  idPatterns[pat] = (idPatterns[pat] ?? 0) + 1;
  const seen = ids.get(m.memberId);
  if (seen) {
    dupIdRows++;
    ids.set(m.memberId, seen + 1);
  } else ids.set(m.memberId, 1);
  valid++;
  if (m.quality.isComplete) complete++;
  if (m.quality.severity === "warning") warning++;
  for (const f of m.quality.flags) flags[f] = (flags[f] ?? 0) + 1;
  if (m.phone) phones.set(m.phone, (phones.get(m.phone) ?? 0) + 1);
  if (m.personKey) persons.set(m.personKey, (persons.get(m.personKey) ?? 0) + 1);
  states[m.state ?? "(missing)"] = (states[m.state ?? "(missing)"] ?? 0) + 1;
  lgas[m.lga ?? "(missing)"] = (lgas[m.lga ?? "(missing)"] ?? 0) + 1;
  wardCounts[`${m.lga} › ${m.ward}`] = (wardCounts[`${m.lga} › ${m.ward}`] ?? 0) + 1;
  const rl = String(raw.lga ?? "");
  if (m.lga) (rawLgaVariants.get(m.lga) ?? rawLgaVariants.set(m.lga, new Set()).get(m.lga)!).add(rl);
  const rw = String(raw.ward ?? "");
  const wk = `${m.lga} › ${m.ward}`;
  if (rawWardVariants.size < 5000) (rawWardVariants.get(wk) ?? rawWardVariants.set(wk, new Set()).get(wk)!).add(rw);
  if (m.registrationDate) {
    const d = m.registrationDate.toISOString();
    months[d.slice(0, 7)] = (months[d.slice(0, 7)] ?? 0) + 1;
    if (!minDate || d < minDate) minDate = d;
    if (!maxDate || d > maxDate) maxDate = d;
  }
  if (rows % 100000 === 0) console.log(`  ${fmt(rows)} rows…`);
}

const headers = await stream.headers;
const countGroups = (m: Map<string, number>) => {
  let groups = 0, members = 0, max = 0;
  for (const n of m.values()) if (n > 1) { groups++; members += n; max = Math.max(max, n); }
  return { groups, rowsInvolved: members, maxPerGroup: max };
};
const unknownWards = Object.entries(wardCounts).filter(([k]) => {
  const [l, w] = k.split(" › ");
  return !(WARDS_BY_LGA[l] ?? []).some((x) => x.name === w);
});
const report = {
  generatedAt: new Date().toISOString(),
  file: { name: path.basename(file), sizeBytes: stat.size, sha256: fileHash, type, sheetHeaders: headers, mapping },
  rows: { total: rows, valid, quarantined, complete, incomplete: valid - complete, withWarnings: warning },
  missingValues: missing,
  cellTypes,
  memberIds: { unique: ids.size, duplicateRows: dupIdRows, patterns: idPatterns },
  duplicateRecords: { exactDuplicateRows: dupRecordRows },
  phones: { classes: phoneClasses, shared: countGroups(phones) },
  possibleDuplicatePersons: countGroups(persons),
  registrationDates: { min: minDate, max: maxDate, byMonth: months },
  geography: {
    states,
    lgas,
    uniqueLgas: Object.keys(lgas).length,
    uniqueWards: Object.keys(wardCounts).length,
    referenceLgas: LGAS.length,
    unknownWards: unknownWards.map(([k, n]) => ({ ward: k, rows: n })),
    lgaSpellingVariants: Object.fromEntries([...rawLgaVariants].filter(([, s]) => s.size > 1).map(([k, s]) => [k, [...s]])),
    wardSpellingVariants: Object.fromEntries([...rawWardVariants].filter(([, s]) => s.size > 1).map(([k, s]) => [k, [...s]])),
  },
  qualityFlags: Object.fromEntries(Object.entries(flags).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, { rows: n, severity: QUALITY_FLAGS[k as keyof typeof QUALITY_FLAGS], label: QUALITY_FLAG_LABELS[k as keyof typeof QUALITY_FLAG_LABELS] }])),
  quarantineReasons: errors,
  durationSeconds: Math.round((Date.now() - t0) / 1000),
};

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "audit-report.json"), JSON.stringify(report, null, 2));
console.log(`\nAudit complete in ${report.durationSeconds}s — ${fmt(rows)} rows, ${fmt(valid)} importable, ${fmt(quarantined)} quarantined.`);
console.log(`Report written to ${path.join(outDir, "audit-report.json")}`);
