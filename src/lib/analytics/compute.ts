/**
 * Analytics aggregations over the members collection. Results are stored in
 * `statssnapshots` with their computation time, so dashboards and the public
 * site read pre-computed figures that always come from real database records.
 * Snapshots are refreshed after imports, edits and on demand.
 */
import { Member, StatsSnapshot, ImportHistory } from "@/lib/models";
import { LGAS, WARDS_BY_LGA } from "@/lib/geo/reference";
import { QUALITY_FLAGS, type QualityFlag } from "@/lib/import/normalize";

export type LgaStat = { lga: string; code: string | null; count: number; complete: number; withWarnings: number; wards: number; firstReg: string | null; lastReg: string | null };
export type WardStat = { lga: string; ward: string; code: string | null; count: number; complete: number };
export type Stats = {
  totals: {
    members: number;
    active: number;
    complete: number;
    incomplete: number;
    withWarnings: number;
    valid: number;
    corrected: number;
    withPhone: number;
    missingMiddleName: number;
  };
  duplicates: { duplicateMemberIds: number; personGroups: number; personRows: number; sharedPhoneGroups: number; sharedPhoneRows: number };
  flags: Record<string, number>;
  byLga: LgaStat[];
  byWard: WardStat[];
  byMonth: { month: string; count: number }[];
  byDay: { day: string; count: number }[];
  dateRange: { min: string | null; max: string | null };
  completeness: { field: string; present: number; percent: number }[];
  geography: { lgasWithMembers: number; wardsWithMembers: number; referenceLgas: number; referenceWards: number };
  imports: { count: number; lastAt: string | null; avgRowsPerSecond: number | null };
};

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Inserts zero-count months between the first and last month so time axes are honest. */
export function fillMonths(rows: { month: string; count: number }[]): { month: string; count: number }[] {
  if (rows.length < 2) return rows;
  const byKey = new Map(rows.map((r) => [r.month, r.count]));
  const out: { month: string; count: number }[] = [];
  let [y, m] = rows[0].month.split("-").map(Number);
  const [ey, em] = rows[rows.length - 1].month.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ month: key, count: byKey.get(key) ?? 0 });
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

export async function computeStats(): Promise<Stats> {
  const [counts, flagAgg, lgaAgg, wardAgg, monthAgg, dayAgg, dupPerson, dupPhone, completenessAgg, importAgg] = await Promise.all([
    Member.aggregate<{ _id: null; members: number; active: number; complete: number; withWarnings: number; valid: number; corrected: number; withPhone: number; min: Date; max: Date }>([
      {
        $group: {
          _id: null,
          members: { $sum: 1 },
          active: { $sum: { $cond: [{ $eq: ["$status", "active"] }, 1, 0] } },
          complete: { $sum: { $cond: ["$quality.isComplete", 1, 0] } },
          withWarnings: { $sum: { $cond: [{ $eq: ["$quality.severity", "warning"] }, 1, 0] } },
          valid: { $sum: { $cond: ["$quality.isValid", 1, 0] } },
          corrected: { $sum: { $cond: [{ $gt: [{ $size: { $ifNull: ["$correctedFields", []] } }, 0] }, 1, 0] } },
          withPhone: { $sum: { $cond: [{ $ne: [{ $ifNull: ["$phone", null] }, null] }, 1, 0] } },
          min: { $min: "$registrationDate" },
          max: { $max: "$registrationDate" },
        },
      },
    ]).allowDiskUse(true),
    Member.aggregate<{ _id: string; n: number }>([{ $unwind: "$quality.flags" }, { $group: { _id: "$quality.flags", n: { $sum: 1 } } }]).allowDiskUse(true),
    Member.aggregate<{ _id: string | null; code: string | null; count: number; complete: number; withWarnings: number; wards: string[]; first: Date; last: Date }>([
      {
        $group: {
          _id: "$lga",
          code: { $first: "$lgaCode" },
          count: { $sum: 1 },
          complete: { $sum: { $cond: ["$quality.isComplete", 1, 0] } },
          withWarnings: { $sum: { $cond: [{ $eq: ["$quality.severity", "warning"] }, 1, 0] } },
          wards: { $addToSet: "$ward" },
          first: { $min: "$registrationDate" },
          last: { $max: "$registrationDate" },
        },
      },
      { $sort: { count: -1 } },
    ]).allowDiskUse(true),
    Member.aggregate<{ _id: { lga: string | null; ward: string | null }; code: string | null; count: number; complete: number }>([
      { $group: { _id: { lga: "$lga", ward: "$ward" }, code: { $first: "$wardCode" }, count: { $sum: 1 }, complete: { $sum: { $cond: ["$quality.isComplete", 1, 0] } } } },
      { $sort: { count: -1 } },
    ]).allowDiskUse(true),
    Member.aggregate<{ _id: string; count: number }>([
      { $match: { registrationDate: { $ne: null } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$registrationDate" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).allowDiskUse(true),
    Member.aggregate<{ _id: string; count: number }>([
      { $match: { registrationDate: { $ne: null } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$registrationDate" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).allowDiskUse(true),
    Member.aggregate<{ groups: number; rows: number }>([
      { $match: { personKey: { $ne: null } } },
      { $group: { _id: "$personKey", n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $group: { _id: null, groups: { $sum: 1 }, rows: { $sum: "$n" } } },
    ]).allowDiskUse(true),
    Member.aggregate<{ groups: number; rows: number }>([
      { $match: { phone: { $ne: null } } },
      { $group: { _id: "$phone", n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $group: { _id: null, groups: { $sum: 1 }, rows: { $sum: "$n" } } },
    ]).allowDiskUse(true),
    Member.aggregate<Record<string, number>>([
      {
        $group: {
          _id: null,
          firstName: { $sum: { $cond: [{ $ifNull: ["$firstName", false] }, 1, 0] } },
          middleName: { $sum: { $cond: [{ $ifNull: ["$middleName", false] }, 1, 0] } },
          lastName: { $sum: { $cond: [{ $ifNull: ["$lastName", false] }, 1, 0] } },
          phone: { $sum: { $cond: [{ $ifNull: ["$phone", false] }, 1, 0] } },
          state: { $sum: { $cond: [{ $ifNull: ["$state", false] }, 1, 0] } },
          lga: { $sum: { $cond: [{ $ifNull: ["$lgaCode", false] }, 1, 0] } },
          ward: { $sum: { $cond: [{ $ifNull: ["$wardCode", false] }, 1, 0] } },
          registrationDate: { $sum: { $cond: [{ $ifNull: ["$registrationDate", false] }, 1, 0] } },
        },
      },
    ]).allowDiskUse(true),
    ImportHistory.aggregate<{ count: number; lastAt: Date; avg: number }>([
      { $match: { status: "completed" } },
      { $group: { _id: null, count: { $sum: 1 }, lastAt: { $max: "$finishedAt" }, avg: { $avg: "$rowsPerSecond" } } },
    ]),
  ]);

  const c = counts[0];
  const members = c?.members ?? 0;
  const flags: Record<string, number> = {};
  for (const f of flagAgg) flags[f._id] = f.n;

  const lgaByName = new Map(LGAS.map((l) => [l.name, l]));
  const byLga: LgaStat[] = lgaAgg.map((r) => ({
    lga: r._id ?? "(missing)",
    code: r.code ?? lgaByName.get(r._id ?? "")?.code ?? null,
    count: r.count,
    complete: r.complete,
    withWarnings: r.withWarnings,
    wards: r.wards.filter(Boolean).length,
    firstReg: iso(r.first),
    lastReg: iso(r.last),
  }));
  const byWard: WardStat[] = wardAgg.map((r) => ({ lga: r._id.lga ?? "(missing)", ward: r._id.ward ?? "(missing)", code: r.code, count: r.count, complete: r.complete }));
  const comp = completenessAgg[0] ?? {};
  const fieldLabels: Record<string, string> = {
    firstName: "First name",
    middleName: "Middle name",
    lastName: "Last name",
    phone: "Valid phone",
    state: "State",
    lga: "Recognised LGA",
    ward: "Recognised ward",
    registrationDate: "Registration date",
  };
  const completeness = Object.entries(fieldLabels).map(([k, label]) => ({
    field: label,
    present: comp[k] ?? 0,
    percent: members ? Math.round(((comp[k] ?? 0) / members) * 10000) / 100 : 0,
  }));
  const imp = importAgg[0];
  return {
    totals: {
      members,
      active: c?.active ?? 0,
      complete: c?.complete ?? 0,
      incomplete: members - (c?.complete ?? 0),
      withWarnings: c?.withWarnings ?? 0,
      valid: c?.valid ?? 0,
      corrected: c?.corrected ?? 0,
      withPhone: c?.withPhone ?? 0,
      missingMiddleName: flags.missing_middle_name ?? 0,
    },
    duplicates: {
      duplicateMemberIds: 0, // enforced by the unique index on memberId; in-file duplicates are quarantined at import
      personGroups: dupPerson[0]?.groups ?? 0,
      personRows: dupPerson[0]?.rows ?? 0,
      sharedPhoneGroups: dupPhone[0]?.groups ?? 0,
      sharedPhoneRows: dupPhone[0]?.rows ?? 0,
    },
    flags,
    byLga,
    byWard,
    byMonth: fillMonths(monthAgg.map((m) => ({ month: m._id, count: m.count }))),
    byDay: dayAgg.map((d) => ({ day: d._id, count: d.count })),
    dateRange: { min: iso(c?.min), max: iso(c?.max) },
    completeness,
    geography: {
      lgasWithMembers: byLga.filter((l) => l.code).length,
      wardsWithMembers: byWard.filter((w) => w.code).length,
      referenceLgas: LGAS.length,
      referenceWards: Object.values(WARDS_BY_LGA).reduce((a, w) => a + w.length, 0),
    },
    imports: { count: imp?.count ?? 0, lastAt: iso(imp?.lastAt), avgRowsPerSecond: imp?.avg ? Math.round(imp.avg) : null },
  };
}

export async function refreshStatsSnapshot(): Promise<{ computedAt: Date; durationMs: number; data: Stats }> {
  const t0 = Date.now();
  const data = await computeStats();
  const computedAt = new Date();
  const durationMs = Date.now() - t0;
  await StatsSnapshot.updateOne({ key: "global" }, { $set: { key: "global", data, computedAt, durationMs } }, { upsert: true });
  return { computedAt, durationMs, data };
}

const WARNING_FLAGS = (Object.keys(QUALITY_FLAGS) as QualityFlag[]).filter((f) => QUALITY_FLAGS[f] === "warning");

/**
 * Flags members that share a phone number or look like the same person
 * registered under different member IDs. Does not merge or delete anything:
 * duplicates are surfaced for human review.
 */
export async function scanDuplicates(): Promise<{ sharedPhone: number; possibleDuplicate: number }> {
  async function flagGroups(field: "phone" | "personKey", flag: QualityFlag) {
    const groups = Member.aggregate<{ _id: string }>([
      { $match: { [field]: { $ne: null } } },
      { $group: { _id: `$${field}`, n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
      { $project: { _id: 1 } },
    ])
      .allowDiskUse(true)
      .cursor({ batchSize: 1000 });
    const keys: string[] = [];
    for await (const g of groups) keys.push(g._id);
    // clear the flag from records that no longer belong to a group
    await Member.updateMany({ "quality.flags": flag, [field]: { $nin: keys } }, { $pull: { "quality.flags": flag } });
    let flagged = 0;
    for (let i = 0; i < keys.length; i += 1000) {
      const r = await Member.updateMany({ [field]: { $in: keys.slice(i, i + 1000) } }, { $addToSet: { "quality.flags": flag } });
      flagged += r.matchedCount;
    }
    return flagged;
  }
  const sharedPhone = await flagGroups("phone", "shared_phone");
  const possibleDuplicate = await flagGroups("personKey", "possible_duplicate_person");
  await recomputeSeverity({ "quality.flags": { $in: ["shared_phone", "possible_duplicate_person"] } });
  await recomputeSeverity({ "quality.severity": "warning" });
  return { sharedPhone, possibleDuplicate };
}

/** Re-derives severity/isValid from flags minus acknowledged flags. */
export async function recomputeSeverity(filter: Record<string, unknown>) {
  await Member.updateMany(filter, [
    {
      $set: {
        "quality.severity": {
          $let: {
            vars: { active: { $setDifference: [{ $ifNull: ["$quality.flags", []] }, { $ifNull: ["$quality.acknowledged", []] }] } },
            in: {
              $cond: [
                { $gt: [{ $size: { $setIntersection: ["$$active", WARNING_FLAGS] } }, 0] },
                "warning",
                { $cond: [{ $gt: [{ $size: "$$active" }, 0] }, "info", "ok"] },
              ],
            },
          },
        },
      },
    },
    { $set: { "quality.isValid": { $ne: ["$quality.severity", "warning"] } } },
  ], { updatePipeline: true, timestamps: false });
}
