/**
 * Row normalisation and validation — the single source of truth for data
 * rules. Used by the dataset audit, the CLI import, the web import and tests.
 *
 * Principles:
 *  - Never invent data. A value that cannot be confidently normalised is
 *    kept raw and flagged, and the normalised field is left empty.
 *  - Never silently drop a row. Rows that cannot be keyed (no member ID)
 *    are quarantined for review; everything else is imported with flags.
 *  - The raw source value is retained whenever normalisation changed it.
 */
import { findLga, findWard, LAGOS_STATE } from "@/lib/geo/reference";

export const MEMBER_FIELDS = [
  "member_id",
  "first_name",
  "middle_name",
  "last_name",
  "home_phone",
  "state",
  "lga",
  "ward",
  "registration_date",
] as const;
export type MemberField = (typeof MEMBER_FIELDS)[number];

export type RawRow = Partial<Record<MemberField, unknown>>;

/** Quality flags. Keep labels in sync with QUALITY_FLAG_LABELS. */
export const QUALITY_FLAGS = {
  // errors — the row is quarantined, not imported
  missing_member_id: "error",
  invalid_member_id: "error",
  duplicate_member_id_in_file: "error",
  // warnings — imported, needs review
  member_id_nonstandard: "warning",
  missing_first_name: "warning",
  missing_last_name: "warning",
  missing_phone: "warning",
  invalid_phone: "warning",
  missing_state: "warning",
  unexpected_state: "warning",
  missing_lga: "warning",
  unknown_lga: "warning",
  missing_ward: "warning",
  unknown_ward: "warning",
  id_lga_mismatch: "warning",
  id_ward_mismatch: "warning",
  missing_registration_date: "warning",
  invalid_registration_date: "warning",
  future_registration_date: "warning",
  name_invalid_characters: "warning",
  formula_cell: "warning",
  shared_phone: "warning",
  possible_duplicate_person: "warning",
  // info — normalised automatically, raw value retained
  missing_middle_name: "info",
  phone_extra_leading_zero: "info",
  phone_missing_leading_zero: "info",
  phone_international_format: "info",
  html_entities_decoded: "info",
  whitespace_trimmed: "info",
} as const;
export type QualityFlag = keyof typeof QUALITY_FLAGS;
export type Severity = "error" | "warning" | "info";

export const QUALITY_FLAG_LABELS: Record<QualityFlag, string> = {
  missing_member_id: "Missing member ID",
  invalid_member_id: "Invalid member ID",
  duplicate_member_id_in_file: "Duplicate member ID in file",
  member_id_nonstandard: "Non-standard member ID format",
  missing_first_name: "Missing first name",
  missing_last_name: "Missing last name",
  missing_phone: "Missing phone number",
  invalid_phone: "Invalid phone number",
  missing_state: "Missing state",
  unexpected_state: "State is not Lagos",
  missing_lga: "Missing LGA",
  unknown_lga: "Unrecognised LGA",
  missing_ward: "Missing ward",
  unknown_ward: "Ward not in LGA reference",
  id_lga_mismatch: "Member ID LGA code ≠ LGA",
  id_ward_mismatch: "Member ID ward code ≠ ward",
  missing_registration_date: "Missing registration date",
  invalid_registration_date: "Invalid registration date",
  future_registration_date: "Registration date in the future",
  name_invalid_characters: "Unusual characters in name",
  formula_cell: "Spreadsheet formula instead of value",
  shared_phone: "Phone shared with another member",
  possible_duplicate_person: "Possible duplicate person",
  missing_middle_name: "No middle name",
  phone_extra_leading_zero: "Phone had extra leading zero",
  phone_missing_leading_zero: "Phone missing leading zero",
  phone_international_format: "Phone in +234 format",
  html_entities_decoded: "HTML entities decoded",
  whitespace_trimmed: "Whitespace trimmed",
};

/** Flags that make a record "incomplete" (a required field is absent or unusable). */
export const INCOMPLETE_FLAGS: QualityFlag[] = [
  "missing_first_name",
  "missing_last_name",
  "missing_phone",
  "invalid_phone",
  "missing_state",
  "missing_lga",
  "missing_ward",
  "missing_registration_date",
  "invalid_registration_date",
];

export type NormalizedMember = {
  memberId: string;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  fullName: string;
  phone: string | null;
  state: string | null;
  lga: string | null;
  lgaCode: string | null;
  ward: string | null;
  wardCode: string | null;
  registrationDate: Date | null;
  searchTokens: string[];
  personKey: string | null;
  quality: { flags: QualityFlag[]; severity: Severity | "ok"; isComplete: boolean; isValid: boolean };
};

export type NormalizeResult =
  | { ok: true; member: NormalizedMember; raw: Record<string, string | null>; rawChanged: Partial<Record<MemberField, string | null>> }
  | { ok: false; memberId: string | null; errors: QualityFlag[]; raw: Record<string, string | null> };

// ─── cell helpers ──────────────────────────────────────────────────────────

type CellInfo = { text: string | null; isFormula: boolean };

/** Converts any spreadsheet/CSV cell value to its raw text form without loss. */
export function cellToText(v: unknown): CellInfo {
  if (v === null || v === undefined) return { text: null, isFormula: false };
  if (v instanceof Date) return { text: isNaN(v.getTime()) ? "Invalid Date" : v.toISOString(), isFormula: false };
  if (typeof v === "number") return { text: Number.isFinite(v) ? numberToPlainString(v) : String(v), isFormula: false };
  if (typeof v === "boolean") return { text: String(v), isFormula: false };
  if (typeof v === "string") return { text: v, isFormula: false };
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) return { text: (o.richText as { text: string }[]).map((r) => r.text).join(""), isFormula: false };
    if ("formula" in o || "sharedFormula" in o) {
      if (o.result !== undefined && o.result !== null && typeof o.result !== "object") {
        return { text: cellToText(o.result).text, isFormula: true };
      }
      return { text: String(o.formula ?? o.sharedFormula ?? ""), isFormula: true };
    }
    if ("text" in o) return { text: String(o.text), isFormula: false };
    if ("error" in o) return { text: String(o.error), isFormula: false };
  }
  return { text: String(v), isFormula: false };
}

function numberToPlainString(n: number): string {
  if (Number.isInteger(n)) return BigInt(n).toString();
  return String(n);
}

const ENTITY_MAP: Record<string, string> = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };

export function decodeHtmlEntities(s: string): string {
  let prev = s;
  // decode up to twice to handle double-encoded values such as "&amp;#039;"
  for (let i = 0; i < 2; i++) {
    const next = prev.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
      if (body[0] === "#") {
        const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
      }
      return ENTITY_MAP[body.toLowerCase()] ?? m;
    });
    if (next === prev) break;
    prev = next;
  }
  return prev;
}

function cleanText(text: string | null, flags: Set<QualityFlag>): string | null {
  if (text === null) return null;
  let s = text;
  if (/&(#x?[0-9a-f]+|[a-z]+);/i.test(s)) {
    const d = decodeHtmlEntities(s);
    if (d !== s) {
      flags.add("html_entities_decoded");
      s = d;
    }
  }
  const collapsed = s.replace(/\s+/g, " ").trim();
  if (collapsed !== s && collapsed.length > 0) flags.add("whitespace_trimmed");
  return collapsed.length ? collapsed : null;
}

// ─── field normalisers ─────────────────────────────────────────────────────

export const MEMBER_ID_STANDARD = /^APC(\d{2})(\d{2})(\d{2})(\d{6})$/;
const MEMBER_ID_ALLOWED = /^[A-Z0-9][A-Z0-9\-/]{2,39}$/;

export function normalizeMemberId(raw: string | null): { id: string | null; error?: QualityFlag; nonstandard?: boolean } {
  if (raw === null) return { id: null, error: "missing_member_id" };
  const id = raw.replace(/\s+/g, "").toUpperCase();
  if (!id) return { id: null, error: "missing_member_id" };
  if (MEMBER_ID_STANDARD.test(id)) return { id };
  if (MEMBER_ID_ALLOWED.test(id)) return { id, nonstandard: true };
  return { id, error: "invalid_member_id" };
}

export type PhoneResult = { phone: string | null; flag?: QualityFlag };

/** Nigerian mobile numbers: 0 + [7|8|9] + [0|1] + 8 digits. */
export function normalizePhone(raw: string | null): PhoneResult {
  if (raw === null || raw.trim() === "") return { phone: null, flag: "missing_phone" };
  const digits = raw.trim().replace(/\.0+$/, "").replace(/\D/g, "");
  if (/^0[789][01]\d{8}$/.test(digits)) return { phone: digits };
  let m = digits.match(/^234([789][01]\d{8})$/);
  if (m) return { phone: "0" + m[1], flag: "phone_international_format" };
  m = digits.match(/^00([789][01]\d{8})$/);
  if (m) return { phone: "0" + m[1], flag: "phone_extra_leading_zero" };
  m = digits.match(/^([789][01]\d{8})$/);
  if (m) return { phone: "0" + m[1], flag: "phone_missing_leading_zero" };
  return { phone: null, flag: "invalid_phone" };
}

const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

export function parseRegistrationDate(v: unknown, now = new Date()): { date: Date | null; flag?: QualityFlag } {
  if (v === null || v === undefined || v === "") return { date: null, flag: "missing_registration_date" };
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else if (typeof v === "number") {
    if (v > 20000 && v < 80000) d = new Date(EXCEL_EPOCH + Math.round(v) * 86400000); // Excel serial
  } else {
    const s = String(v).trim();
    let m: RegExpMatchArray | null;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/))) {
      d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
      if (d.getUTCDate() !== +m[3]) d = null;
    } else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
      // Nigerian convention: day/month/year
      d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
      if (d.getUTCDate() !== +m[1] || d.getUTCMonth() !== +m[2] - 1) d = null;
    } else if (/^\d{5}(\.\d+)?$/.test(s)) {
      return parseRegistrationDate(Number(s), now);
    }
  }
  if (!d || isNaN(d.getTime()) || d.getUTCFullYear() < 1990) return { date: null, flag: "invalid_registration_date" };
  // store as UTC midnight: registration dates are calendar dates
  const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  if (day.getTime() > now.getTime() + 86400000) return { date: day, flag: "future_registration_date" };
  return { date: day };
}

export function tokenizeName(...parts: (string | null)[]): string[] {
  const tokens = new Set<string>();
  for (const p of parts) {
    if (!p) continue;
    for (const t of p.toUpperCase().split(/[^A-Z0-9]+/)) if (t.length > 0) tokens.add(t);
  }
  return [...tokens];
}

/** A key that identifies the same person across different member IDs. */
export function personKey(first: string | null, last: string | null, phone: string | null): string | null {
  if (!first || !last || !phone) return null;
  return `${first.toUpperCase()}|${last.toUpperCase()}|${phone}`;
}

// ─── row normaliser ────────────────────────────────────────────────────────

export function normalizeRow(row: RawRow, now = new Date()): NormalizeResult {
  const flags = new Set<QualityFlag>();
  const raw: Record<string, string | null> = {};
  const formulaFields: MemberField[] = [];
  for (const f of MEMBER_FIELDS) {
    const info = cellToText(row[f]);
    raw[f] = info.text;
    if (info.isFormula) formulaFields.push(f);
  }
  if (formulaFields.length) flags.add("formula_cell");

  const idRes = normalizeMemberId(raw.member_id === null ? null : raw.member_id.trim() || null);
  if (idRes.error) return { ok: false, memberId: idRes.id, errors: [idRes.error], raw };
  const memberId = idRes.id!;
  if (idRes.nonstandard) flags.add("member_id_nonstandard");

  const upper = (s: string | null) => (s === null ? null : s.toUpperCase());
  const name = (field: MemberField) => {
    let v = cleanText(raw[field], flags);
    if (v && formulaFields.includes(field)) v = v.replace(/^=+/, "").trim() || null;
    if (v && /[^A-Za-z\s\-'.]/.test(v)) flags.add("name_invalid_characters");
    return upper(v);
  };
  const firstName = name("first_name");
  const middleName = name("middle_name");
  const lastName = name("last_name");
  if (!firstName) flags.add("missing_first_name");
  if (!lastName) flags.add("missing_last_name");
  if (!middleName) flags.add("missing_middle_name");

  const ph = normalizePhone(raw.home_phone);
  if (ph.flag) flags.add(ph.flag);

  const stateText = upper(cleanText(raw.state, flags));
  if (!stateText) flags.add("missing_state");
  else if (stateText !== LAGOS_STATE.name) flags.add("unexpected_state");

  const lgaText = upper(cleanText(raw.lga, flags));
  let lga: string | null = lgaText;
  let lgaCode: string | null = null;
  if (!lgaText) flags.add("missing_lga");
  else {
    const ref = findLga(lgaText);
    if (ref) {
      lga = ref.name;
      lgaCode = ref.code;
    } else flags.add("unknown_lga");
  }

  const wardText = upper(cleanText(raw.ward, flags));
  let ward: string | null = wardText;
  let wardCode: string | null = null;
  if (!wardText) flags.add("missing_ward");
  else if (lgaCode && lga) {
    const w = findWard(lga, wardText);
    if (w) {
      ward = w.name;
      wardCode = w.code;
    } else flags.add("unknown_ward");
  }

  const idm = memberId.match(MEMBER_ID_STANDARD);
  if (idm) {
    if (lgaCode && idm[2] !== lgaCode) flags.add("id_lga_mismatch");
    else if (wardCode && idm[3] !== wardCode) flags.add("id_ward_mismatch");
  }

  const dt = parseRegistrationDate(row.registration_date ?? null, now);
  if (dt.flag) flags.add(dt.flag);

  const fullName = [firstName, middleName, lastName].filter(Boolean).join(" ");
  const flagList = [...flags].sort();
  const severity: Severity | "ok" = flagList.some((f) => QUALITY_FLAGS[f] === "warning")
    ? "warning"
    : flagList.length
      ? "info"
      : "ok";
  const isComplete = !flagList.some((f) => INCOMPLETE_FLAGS.includes(f));

  const normalizedAsText: Record<MemberField, string | null> = {
    member_id: memberId,
    first_name: firstName,
    middle_name: middleName,
    last_name: lastName,
    home_phone: ph.phone,
    state: stateText,
    lga,
    ward,
    registration_date: dt.date ? dt.date.toISOString() : null,
  };
  const rawChanged: Partial<Record<MemberField, string | null>> = {};
  for (const f of MEMBER_FIELDS) {
    if (f === "registration_date") {
      // only keep raw dates when they were not real date cells
      const n = normalizedAsText[f];
      const sameDay = n !== null && raw[f] !== null && raw[f]!.trim().startsWith(n.slice(0, 10));
      if (!(row.registration_date instanceof Date) && !sameDay && raw[f] !== n) rawChanged[f] = raw[f];
      continue;
    }
    if (raw[f] !== normalizedAsText[f]) rawChanged[f] = raw[f];
  }

  return {
    ok: true,
    raw,
    rawChanged,
    member: {
      memberId,
      firstName,
      middleName,
      lastName,
      fullName,
      phone: ph.phone,
      state: stateText,
      lga,
      lgaCode,
      ward,
      wardCode,
      registrationDate: dt.date,
      searchTokens: tokenizeName(firstName, middleName, lastName),
      personKey: personKey(firstName, lastName, ph.phone),
      quality: { flags: flagList, severity, isComplete, isValid: severity !== "warning" },
    },
  };
}

// ─── header mapping ────────────────────────────────────────────────────────

const HEADER_ALIASES: Record<MemberField, string[]> = {
  member_id: ["member_id", "memberid", "member id", "membership id", "membership_id", "id", "membership number", "member no", "member number"],
  first_name: ["first_name", "firstname", "first name", "given name", "forename"],
  middle_name: ["middle_name", "middlename", "middle name", "other name", "other names", "othernames"],
  last_name: ["last_name", "lastname", "last name", "surname", "family name"],
  home_phone: ["home_phone", "phone", "phone number", "phone_number", "mobile", "mobile number", "telephone", "gsm", "home phone"],
  state: ["state", "state name"],
  lga: ["lga", "local government", "local government area", "lga name"],
  ward: ["ward", "ward name", "registration area"],
  registration_date: ["registration_date", "registration date", "date registered", "reg date", "date_registered", "date"],
};

export function suggestMapping(headers: string[]): Partial<Record<MemberField, string>> {
  const out: Partial<Record<MemberField, string>> = {};
  const norm = (s: string) => s.toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  for (const f of MEMBER_FIELDS) {
    const aliases = HEADER_ALIASES[f].map(norm);
    const hit = headers.find((h) => aliases.includes(norm(h)));
    if (hit) out[f] = hit;
  }
  return out;
}

export function applyMapping(record: Record<string, unknown>, mapping: Partial<Record<MemberField, string>>): RawRow {
  const row: RawRow = {};
  for (const f of MEMBER_FIELDS) {
    const src = mapping[f];
    row[f] = src ? record[src] : undefined;
  }
  return row;
}
