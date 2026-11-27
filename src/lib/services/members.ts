import "server-only";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { Member, ImportJob } from "@/lib/models";
import type { CurrentUser } from "@/lib/auth/session";
import { HttpError } from "@/lib/auth/guard";
import { audit, maskPhone } from "@/lib/services/audit";
import { MemberSearchSchema, type MemberSearch, type MemberUpdate } from "@/lib/validation/members";
import { findLga, findWard } from "@/lib/geo/reference";
import { MEMBER_ID_STANDARD, normalizePhone, normalizeRow, personKey, tokenizeName, type QualityFlag } from "@/lib/import/normalize";
import { recomputeSeverity } from "@/lib/analytics/compute";

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Offset pagination is bounded; beyond this depth users are asked to narrow the search. */
export const MAX_SKIP = 20_000;

export type MemberRow = {
  id: string;
  memberId: string;
  fullName: string;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  state: string | null;
  lga: string | null;
  ward: string | null;
  registrationDate: string | null;
  severity: string;
  flags: string[];
  phone?: string | null;
  corrected: boolean;
};

export type SearchResult = { rows: MemberRow[]; total: number; totalIsLowerBound: boolean; page: number; pageSize: number; maxPage: number; sort: string; tookMs: number };

/** Builds an index-friendly MongoDB filter from validated search parameters. */
export function buildFilter(p: MemberSearch): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  if (p.state) f.state = p.state.toUpperCase();
  if (p.lga) f.lga = findLga(p.lga)?.name ?? p.lga.toUpperCase();
  if (p.ward) f.ward = p.ward.toUpperCase();
  if (p.from || p.to) {
    const r: Record<string, Date> = {};
    if (p.from) r.$gte = new Date(`${p.from}T00:00:00.000Z`);
    if (p.to) r.$lte = new Date(`${p.to}T00:00:00.000Z`);
    f.registrationDate = r;
  }
  if (p.flag) f["quality.flags"] = p.flag;
  if (p.severity) f["quality.severity"] = p.severity;
  if (p.corrected === "1") f["correctedFields.0"] = { $exists: true };
  if (p.corrected === "0") f["correctedFields.0"] = { $exists: false };

  const q = p.q?.trim();
  if (q) {
    const upper = q.toUpperCase();
    const looksLikeId = /^APC\d*$/i.test(q.replace(/\s/g, "")) || (p.field === "memberId");
    if (looksLikeId) {
      const id = upper.replace(/\s/g, "");
      f.memberId = MEMBER_ID_STANDARD.test(id) ? id : { $regex: `^${escapeRx(id)}` };
    } else if (p.field === "firstName" || p.field === "middleName" || p.field === "lastName") {
      f[p.field] = { $regex: `^${escapeRx(upper)}` };
    } else {
      // "any" / "fullName": every typed word must prefix-match one of the name tokens
      const tokens = tokenizeName(upper).slice(0, 5);
      if (tokens.length === 1) f.searchTokens = { $regex: `^${escapeRx(tokens[0])}` };
      else if (tokens.length > 1) f.searchTokens = { $all: tokens.map((t) => new RegExp(`^${escapeRx(t)}`)) };
    }
  }
  return f;
}

function toRow(m: Record<string, unknown>, withPhone: boolean): MemberRow {
  const q = (m.quality ?? {}) as { severity?: string; flags?: string[] };
  return {
    id: String(m._id),
    memberId: m.memberId as string,
    fullName: (m.fullName as string) || [m.firstName, m.middleName, m.lastName].filter(Boolean).join(" "),
    firstName: (m.firstName as string) ?? null,
    middleName: (m.middleName as string) ?? null,
    lastName: (m.lastName as string) ?? null,
    state: (m.state as string) ?? null,
    lga: (m.lga as string) ?? null,
    ward: (m.ward as string) ?? null,
    registrationDate: m.registrationDate ? (m.registrationDate as Date).toISOString() : null,
    severity: q.severity ?? "ok",
    flags: q.flags ?? [],
    corrected: Array.isArray(m.correctedFields) && (m.correctedFields as string[]).length > 0,
    ...(withPhone ? { phone: (m.phone as string) ?? null } : {}),
  };
}

const SORT_SPECS: Record<NonNullable<MemberSearch["sort"]>, (dir: 1 | -1) => Record<string, 1 | -1> | null> = {
  // index order of the matched name token — fast for prefix searches over 900k records
  relevance: () => null,
  lastName: (d) => ({ lastName: d, firstName: d }),
  firstName: (d) => ({ firstName: d }),
  memberId: (d) => ({ memberId: d }),
  registrationDate: (d) => ({ registrationDate: d }),
  lga: (d) => ({ lga: d, ward: d, lastName: d, firstName: d }),
  ward: (d) => ({ lga: d, ward: d, lastName: d, firstName: d }),
};

export async function searchMembers(user: CurrentUser, input: unknown): Promise<SearchResult> {
  const t0 = Date.now();
  const p = MemberSearchSchema.parse(input);
  await connectDB();
  const filter = buildFilter(p);
  const withPhone = user.permissions.includes("members.read_phone");
  const skip = (p.page - 1) * p.pageSize;
  if (skip > MAX_SKIP) throw new HttpError(400, "That page is too deep. Narrow the search with filters.");
  const projection: Record<string, 1> = { memberId: 1, fullName: 1, firstName: 1, middleName: 1, lastName: 1, state: 1, lga: 1, ward: 1, registrationDate: 1, quality: 1, correctedFields: 1 };
  if (withPhone) projection.phone = 1;

  const isEmpty = Object.keys(filter).length === 0;
  const textSearch = "searchTokens" in filter;
  const sortKey = p.sort ?? (textSearch ? "relevance" : "memberId" in filter ? "memberId" : "lastName");
  const sortSpec = sortKey === "relevance" && !textSearch ? SORT_SPECS.lastName(1) : SORT_SPECS[sortKey](p.dir === "asc" ? 1 : -1);
  let query = Member.find(filter, projection);
  if (sortSpec) query = query.sort(sortSpec);
  const rowsP = query
    .skip(skip)
    .limit(p.pageSize)
    .maxTimeMS(15_000)
    .lean();
  const countP = (async (): Promise<{ total: number; lower: boolean }> => {
    if (isEmpty) return { total: await Member.estimatedDocumentCount(), lower: false };
    try {
      return { total: await Member.countDocuments(filter).maxTimeMS(5_000), lower: false };
    } catch {
      // very broad text prefixes: report a lower bound instead of blocking
      return { total: await Member.countDocuments(filter, { limit: 10_000 }), lower: true };
    }
  })();
  const [rows, count] = await Promise.all([rowsP, countP]);
  const maxPage = Math.max(1, Math.min(Math.ceil(count.total / p.pageSize), Math.floor(MAX_SKIP / p.pageSize) + 1));
  return { rows: rows.map((r) => toRow(r as Record<string, unknown>, withPhone)), total: count.total, totalIsLowerBound: count.lower, page: p.page, pageSize: p.pageSize, maxPage, sort: sortKey, tookMs: Date.now() - t0 };
}

export async function getMemberDetail(user: CurrentUser, memberId: string) {
  await connectDB();
  const m = await Member.findOne({ memberId: memberId.toUpperCase() }).lean<Record<string, unknown> & { _id: Types.ObjectId }>();
  if (!m) return null;
  const withPhone = user.permissions.includes("members.read_phone");
  const phone = m.phone as string | null;
  const pk = m.personKey as string | null;
  const [related, job] = await Promise.all([
    Member.find(
      { _id: { $ne: m._id }, $or: [...(pk ? [{ personKey: pk }] : []), ...(phone ? [{ phone }] : [])] },
      { memberId: 1, fullName: 1, lga: 1, ward: 1, registrationDate: 1, personKey: 1 },
    )
      .limit(10)
      .lean(),
    (m.source as { jobId?: Types.ObjectId })?.jobId ? ImportJob.findById((m.source as { jobId: Types.ObjectId }).jobId, { fileName: 1, createdAt: 1 }).lean() : null,
  ]);
  await audit(user, { action: "member.view", targetType: "Member", targetId: m.memberId as string, summary: `Viewed member ${m.memberId}${withPhone ? " (phone visible)" : ""}` });
  const source = (m.source ?? {}) as { row?: number; importedAt?: Date; raw?: Record<string, string | null> };
  const corrections = ((m.corrections ?? []) as { field: string; from: unknown; to: unknown; byName?: string; reason?: string; at: Date }[]).map((c) => ({
    field: c.field,
    from: c.field === "phone" && !withPhone ? maskPhone(c.from as string) : c.from instanceof Date ? c.from.toISOString() : (c.from as string | null),
    to: c.field === "phone" && !withPhone ? maskPhone(c.to as string) : c.to instanceof Date ? c.to.toISOString() : (c.to as string | null),
    byName: c.byName ?? "—",
    reason: c.reason ?? "",
    at: c.at.toISOString(),
  }));
  const rawSource = source.raw ? { ...source.raw } : undefined;
  if (rawSource && !withPhone && "home_phone" in rawSource) rawSource.home_phone = maskPhone(rawSource.home_phone);
  return {
    ...toRow(m, withPhone),
    lgaCode: (m.lgaCode as string) ?? null,
    wardCode: (m.wardCode as string) ?? null,
    isComplete: !!(m.quality as { isComplete?: boolean })?.isComplete,
    acknowledged: ((m.quality as { acknowledged?: string[] })?.acknowledged ?? []) as string[],
    correctedFields: (m.correctedFields as string[]) ?? [],
    corrections: corrections.reverse(),
    source: { row: source.row ?? null, importedAt: source.importedAt?.toISOString() ?? null, fileName: (job as { fileName?: string } | null)?.fileName ?? null, jobId: job?._id?.toString() ?? null, raw: rawSource },
    related: related.map((r) => ({
      memberId: r.memberId,
      fullName: r.fullName,
      lga: r.lga,
      ward: r.ward,
      registrationDate: r.registrationDate?.toISOString() ?? null,
      reason: pk && r.personKey === pk ? "Same name and phone" : "Same phone number",
    })),
    createdAt: (m.createdAt as Date)?.toISOString(),
    updatedAt: (m.updatedAt as Date)?.toISOString(),
  };
}

const SOURCE_FLAGS: QualityFlag[] = ["html_entities_decoded", "whitespace_trimmed", "phone_extra_leading_zero", "phone_missing_leading_zero", "phone_international_format"];
const NAME_FIELDS = ["firstName", "middleName", "lastName"];

/**
 * Applies an administrative correction. The original imported value is kept
 * in the corrections history, the field is marked as corrected (so future
 * imports never overwrite it) and quality flags are re-evaluated with the
 * same rules used at import time.
 */
export async function updateMember(user: CurrentUser, memberId: string, input: MemberUpdate) {
  await connectDB();
  const m = await Member.findOne({ memberId: memberId.toUpperCase() }).lean<Record<string, unknown> & { _id: Types.ObjectId; updatedAt: Date }>();
  if (!m) throw new HttpError(404, "Member not found");
  if (m.updatedAt.toISOString() !== input.expectedUpdatedAt) throw new HttpError(409, "This record was changed by someone else. Reload it and try again.");
  if (!user.permissions.includes("members.read_phone") && input.changes.phone !== undefined) throw new HttpError(403, "You cannot edit phone numbers.");

  const next: Record<string, unknown> = {};
  const errors: Record<string, string> = {};
  const c = input.changes;
  for (const f of NAME_FIELDS) {
    const v = c[f as keyof typeof c];
    if (v === undefined) continue;
    const up = v.replace(/\s+/g, " ").trim().toUpperCase() || null;
    if (up && !/^[A-Z][A-Z\s\-'.]*$/.test(up)) errors[f] = "Use letters, spaces, hyphens and apostrophes only";
    if (!up && f !== "middleName") errors[f] = "Required";
    next[f] = up;
  }
  if (c.phone !== undefined) {
    if (c.phone === "") next.phone = null;
    else {
      const ph = normalizePhone(c.phone);
      if (!ph.phone) errors.phone = "Enter a valid Nigerian mobile number, e.g. 08031234567";
      else next.phone = ph.phone;
    }
  }
  const lgaName = c.lga !== undefined ? findLga(c.lga)?.name : (m.lga as string | null);
  if (c.lga !== undefined) {
    if (!lgaName) errors.lga = "Choose one of the 20 LGAs";
    else next.lga = lgaName;
  }
  if (c.ward !== undefined || c.lga !== undefined) {
    const wardIn = c.ward ?? (m.ward as string);
    const w = lgaName && wardIn ? findWard(lgaName, wardIn) : undefined;
    if (!w) errors.ward = "Choose a ward that belongs to the selected LGA";
    else next.ward = w.name;
  }
  if (c.registrationDate !== undefined) {
    const d = new Date(`${c.registrationDate}T00:00:00.000Z`);
    if (isNaN(d.getTime()) || d > new Date()) errors.registrationDate = "Enter a valid date that is not in the future";
    else next.registrationDate = d;
  }
  if (Object.keys(errors).length) throw Object.assign(new HttpError(422, "Please fix the highlighted fields."), { fieldErrors: errors });

  const changed = Object.entries(next).filter(([k, v]) => {
    const old = m[k];
    if (v instanceof Date) return !(old instanceof Date) || old.getTime() !== v.getTime();
    return (old ?? null) !== (v ?? null);
  });
  if (!changed.length) return { changed: 0 };

  const merged = { ...m, ...Object.fromEntries(changed) } as Record<string, unknown>;
  const res = normalizeRow(
    {
      member_id: m.memberId,
      first_name: merged.firstName,
      middle_name: merged.middleName,
      last_name: merged.lastName,
      home_phone: merged.phone,
      state: merged.state,
      lga: merged.lga,
      ward: merged.ward,
      registration_date: merged.registrationDate,
    },
    new Date(),
  );
  if (!res.ok) throw new HttpError(422, "The corrected record would be invalid.");
  const oldFlags = ((m.quality as { flags?: QualityFlag[] })?.flags ?? []) as QualityFlag[];
  const touchedNames = changed.some(([k]) => NAME_FIELDS.includes(k));
  const keep = oldFlags.filter((f) => SOURCE_FLAGS.includes(f) || (f === "formula_cell" && !touchedNames));
  const flags = [...new Set([...res.member.quality.flags.filter((f) => f !== "missing_middle_name" || !merged.middleName), ...keep])];
  const now = new Date();
  const set: Record<string, unknown> = {
    ...Object.fromEntries(changed),
    fullName: res.member.fullName,
    searchTokens: res.member.searchTokens,
    personKey: personKey(merged.firstName as string, merged.lastName as string, merged.phone as string),
    lgaCode: res.member.lgaCode,
    wardCode: res.member.wardCode,
    "quality.flags": flags,
    "quality.isComplete": res.member.quality.isComplete,
    updatedAt: now,
  };
  const corrections = changed.map(([field, to]) => ({ field, from: m[field] ?? null, to: to ?? null, by: new Types.ObjectId(user.id), byName: user.name, reason: input.reason, at: now }));
  const upd = await Member.updateOne(
    { _id: m._id, updatedAt: m.updatedAt },
    { $set: set, $push: { corrections: { $each: corrections } }, $addToSet: { correctedFields: { $each: changed.map(([k]) => k) } } },
    { timestamps: false },
  );
  if (!upd.matchedCount) throw new HttpError(409, "This record was changed by someone else. Reload it and try again.");
  // shared-phone / duplicate flags depend on other records: re-check this one cheaply
  await refreshDuplicateFlags([m._id]);
  await recomputeSeverity({ _id: m._id });
  await audit(user, {
    action: "member.update",
    targetType: "Member",
    targetId: m.memberId as string,
    summary: `Corrected ${changed.map(([k]) => k).join(", ")} for ${m.memberId}`,
    metadata: {
      reason: input.reason,
      changes: corrections.map((x) => ({ field: x.field, from: x.field === "phone" ? maskPhone(x.from as string) : x.from, to: x.field === "phone" ? maskPhone(x.to as string) : x.to })),
    },
  });
  return { changed: changed.length };
}

async function refreshDuplicateFlags(ids: Types.ObjectId[]) {
  const docs = await Member.find({ _id: { $in: ids } }, { phone: 1, personKey: 1 }).lean();
  for (const d of docs) {
    const [phoneCount, personCount] = await Promise.all([
      d.phone ? Member.countDocuments({ phone: d.phone }) : 0,
      d.personKey ? Member.countDocuments({ personKey: d.personKey }) : 0,
    ]);
    const add: string[] = [];
    const pull: string[] = [];
    (phoneCount > 1 ? add : pull).push("shared_phone");
    (personCount > 1 ? add : pull).push("possible_duplicate_person");
    if (pull.length) await Member.updateOne({ _id: d._id }, { $pull: { "quality.flags": { $in: pull } } }, { timestamps: false });
    if (add.length) await Member.updateOne({ _id: d._id }, { $addToSet: { "quality.flags": { $each: add } } }, { timestamps: false });
  }
}

export async function acknowledgeFlags(user: CurrentUser, memberId: string, flags: string[], note: string) {
  await connectDB();
  const m = await Member.findOne({ memberId: memberId.toUpperCase() }, { _id: 1, quality: 1 }).lean<{ _id: Types.ObjectId; quality: { flags: string[] } }>();
  if (!m) throw new HttpError(404, "Member not found");
  const valid = flags.filter((f) => m.quality.flags.includes(f));
  if (!valid.length) return;
  await Member.updateOne(
    { _id: m._id },
    { $addToSet: { "quality.acknowledged": { $each: valid } }, $set: { "quality.reviewedAt": new Date(), "quality.reviewedBy": new Types.ObjectId(user.id) } },
  );
  await recomputeSeverity({ _id: m._id });
  await audit(user, { action: "quality.acknowledge", targetType: "Member", targetId: memberId, summary: `Acknowledged ${valid.join(", ")}`, metadata: { note } });
}
