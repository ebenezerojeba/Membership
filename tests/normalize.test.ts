import { describe, expect, it } from "vitest";
import { normalizePhone, normalizeRow, parseRegistrationDate, decodeHtmlEntities, suggestMapping, cellToText } from "@/lib/import/normalize";

const base = {
  member_id: "APC240110002315",
  first_name: "ADEDAMOLA",
  middle_name: "PETER",
  last_name: "IDOWU",
  home_phone: "08135795003",
  state: "LAGOS",
  lga: "AGEGE",
  ward: "ORILE AGEGE/OKO OBA",
  registration_date: new Date("2026-05-05T00:00:00.000Z"),
};
const NOW = new Date("2026-11-27T12:00:00Z");

describe("normalizePhone", () => {
  it("accepts valid Nigerian mobile numbers and preserves leading zero", () => {
    expect(normalizePhone("08135795003")).toEqual({ phone: "08135795003" });
  });
  it("fixes an extra leading zero", () => {
    expect(normalizePhone("008170373357")).toEqual({ phone: "08170373357", flag: "phone_extra_leading_zero" });
  });
  it("restores a lost leading zero from numeric cells", () => {
    expect(normalizePhone("8170373357")).toEqual({ phone: "08170373357", flag: "phone_missing_leading_zero" });
  });
  it("converts +234 numbers", () => {
    expect(normalizePhone("+2348170373357")).toEqual({ phone: "08170373357", flag: "phone_international_format" });
  });
  it("handles float-like strings from spreadsheets", () => {
    expect(normalizePhone("8170373357.0").phone).toBe("08170373357");
  });
  it("rejects unusable numbers without inventing digits", () => {
    expect(normalizePhone("0803123")).toEqual({ phone: null, flag: "invalid_phone" });
    expect(normalizePhone("06012345678")).toEqual({ phone: null, flag: "invalid_phone" });
    expect(normalizePhone("")).toEqual({ phone: null, flag: "missing_phone" });
  });
});

describe("parseRegistrationDate", () => {
  it("parses ISO, day-first and Excel serial dates as UTC calendar dates", () => {
    expect(parseRegistrationDate("2026-01-15", NOW).date?.toISOString()).toBe("2026-01-15T00:00:00.000Z");
    expect(parseRegistrationDate("15/01/2026", NOW).date?.toISOString()).toBe("2026-01-15T00:00:00.000Z");
    expect(parseRegistrationDate(46037, NOW).date?.toISOString()).toBe("2026-01-15T00:00:00.000Z");
  });
  it("flags invalid and future dates", () => {
    expect(parseRegistrationDate("31/02/2026", NOW).flag).toBe("invalid_registration_date");
    expect(parseRegistrationDate("not a date", NOW).flag).toBe("invalid_registration_date");
    expect(parseRegistrationDate("2027-03-01", NOW).flag).toBe("future_registration_date");
  });
});

describe("normalizeRow", () => {
  it("normalises a clean row with no flags except none", () => {
    const r = normalizeRow(base, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.member.memberId).toBe("APC240110002315");
    expect(r.member.lgaCode).toBe("01");
    expect(r.member.wardCode).toBe("10");
    expect(r.member.quality.flags).toEqual([]);
    expect(r.member.quality.isComplete).toBe(true);
    expect(r.member.searchTokens).toEqual(["ADEDAMOLA", "PETER", "IDOWU"]);
    expect(r.rawChanged).toEqual({});
  });
  it("quarantines rows without a member ID", () => {
    const r = normalizeRow({ ...base, member_id: "  " }, NOW);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual(["missing_member_id"]);
  });
  it("decodes HTML entities and keeps the raw value", () => {
    const r = normalizeRow({ ...base, last_name: "O&#039;NEIL", ward: "ORILE AGEGE/OKO OBA" }, NOW);
    if (!r.ok) throw new Error();
    expect(r.member.lastName).toBe("O'NEIL");
    expect(r.member.quality.flags).toContain("html_entities_decoded");
    expect(r.rawChanged.last_name).toBe("O&#039;NEIL");
  });
  it("matches ward names case-insensitively and with encoded ampersands", () => {
    const r = normalizeRow({ ...base, member_id: "APC240501000001", lga: "Apapa", ward: "APAPA I (MARINE RD. &amp; ENVIRONS)" }, NOW);
    if (!r.ok) throw new Error();
    expect(r.member.lga).toBe("APAPA");
    expect(r.member.ward).toBe("APAPA I (MARINE RD. & ENVIRONS)");
    expect(r.member.wardCode).toBe("01");
  });
  it("flags member IDs whose ward code disagrees with the ward column", () => {
    const r = normalizeRow({ ...base, member_id: "APC240104000001", ward: "ISALE ODO" }, NOW);
    if (!r.ok) throw new Error();
    expect(r.member.quality.flags).toContain("id_ward_mismatch");
  });
  it("flags unknown LGAs without guessing", () => {
    const r = normalizeRow({ ...base, lga: "ATLANTIS" }, NOW);
    if (!r.ok) throw new Error();
    expect(r.member.lga).toBe("ATLANTIS");
    expect(r.member.lgaCode).toBeNull();
    expect(r.member.quality.flags).toContain("unknown_lga");
  });
  it("treats formula cells as flagged values", () => {
    const r = normalizeRow({ ...base, first_name: { formula: "-OLU" } }, NOW);
    if (!r.ok) throw new Error();
    expect(r.member.quality.flags).toContain("formula_cell");
  });
  it("keeps member_id and phone as strings even from numeric cells", () => {
    expect(cellToText(8135795003).text).toBe("8135795003");
    const r = normalizeRow({ ...base, home_phone: 8135795003 }, NOW);
    if (!r.ok) throw new Error();
    expect(r.member.phone).toBe("08135795003");
    expect(r.rawChanged.home_phone).toBe("8135795003");
  });
});

describe("helpers", () => {
  it("decodes double-encoded entities", () => {
    expect(decodeHtmlEntities("A &amp;#039; B")).toBe("A ' B");
  });
  it("suggests header mappings", () => {
    expect(suggestMapping(["Member ID", "Surname", "First Name", "Phone Number", "LGA", "Ward", "State", "Registration Date"])).toMatchObject({
      member_id: "Member ID", last_name: "Surname", first_name: "First Name", home_phone: "Phone Number",
    });
  });
});
