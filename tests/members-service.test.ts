/**
 * Membership service tests (search, corrections, permissions) against an
 * in-memory MongoDB with synthetic test records.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

let server: MongoMemoryServer;
type Svc = typeof import("@/lib/services/members");
let svc: Svc;
let Member: typeof import("@/lib/models").Member;
let AuditLog: typeof import("@/lib/models").AuditLog;
import type { CurrentUser } from "@/lib/auth/session";
import { ALL_PERMISSIONS, roleDef } from "@/lib/auth/permissions";

const admin: CurrentUser = { id: new mongoose.Types.ObjectId().toHexString(), email: "a@test.local", name: "Test Admin", role: "SUPER_ADMIN", roleName: "Super Admin", permissions: ALL_PERMISSIONS, mustChangePassword: false, sessionId: "s" };
const viewer: CurrentUser = { ...admin, id: new mongoose.Types.ObjectId().toHexString(), role: "VIEWER", roleName: "Viewer", permissions: roleDef("VIEWER")!.permissions };

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  process.env.MONGODB_URI = server.getUri();
  process.env.MONGODB_DB = "test";
  process.env.SESSION_SECRET = "x".repeat(40);
  const { connectDB } = await import("@/lib/db/connect");
  await connectDB();
  ({ Member, AuditLog } = await import("@/lib/models"));
  svc = await import("@/lib/services/members");
  const { normalizeRow } = await import("@/lib/import/normalize");
  await Member.syncIndexes();
  const people = [
    ["APC240110000001", "ADEDAMOLA", "PETER", "IDOWU", "08135795003", "AGEGE", "ORILE AGEGE/OKO OBA"],
    ["APC240110000002", "ADEBAYO", "", "OKONKWO", "08135795004", "AGEGE", "ORILE AGEGE/OKO OBA"],
    ["APC240301000001", "BOLA", "ADE", "SMITH", "bad", "ALIMOSHO", "SHASHA/AKOWONJO"],
    ["APC240301000002", "CHIDI", "", "ADEYEMI", "08035550000", "ALIMOSHO", "SHASHA/AKOWONJO"],
  ];
  for (const [id, f, m, l, p, lga, ward] of people) {
    const r = normalizeRow({ member_id: id, first_name: f, middle_name: m, last_name: l, home_phone: p, state: "LAGOS", lga, ward, registration_date: new Date("2026-01-10") });
    if (!r.ok) throw new Error("fixture");
    await Member.create({ ...r.member, source: { row: 2, importedAt: new Date() } });
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

describe("searchMembers", () => {
  it("finds by any name token prefix, in any order", async () => {
    const r = await svc.searchMembers(admin, { q: "ade" });
    expect(r.rows.map((x) => x.memberId).sort()).toEqual(["APC240110000001", "APC240110000002", "APC240301000001", "APC240301000002"]);
    const two = await svc.searchMembers(admin, { q: "idowu ade" });
    expect(two.rows.map((x) => x.memberId)).toEqual(["APC240110000001"]);
  });
  it("searches a specific field and by member ID", async () => {
    expect((await svc.searchMembers(admin, { q: "ade", field: "lastName" })).total).toBe(1);
    expect((await svc.searchMembers(admin, { q: "APC240301" })).total).toBe(2);
    expect((await svc.searchMembers(admin, { q: "apc240110000002" })).rows[0].fullName).toBe("ADEBAYO OKONKWO");
  });
  it("filters by location and quality flag", async () => {
    expect((await svc.searchMembers(admin, { lga: "alimosho" })).total).toBe(2);
    expect((await svc.searchMembers(admin, { flag: "invalid_phone" })).rows[0].memberId).toBe("APC240301000001");
  });
  it("only returns phone numbers to permitted roles", async () => {
    expect((await svc.searchMembers(admin, { q: "APC240110000001" })).rows[0].phone).toBe("08135795003");
    expect("phone" in (await svc.searchMembers(viewer, { q: "APC240110000001" })).rows[0]).toBe(false);
  });
  it("neutralises regex and operator characters in queries", async () => {
    // punctuation is stripped by the tokenizer, so ".*" is an empty name query, not a regex
    expect((await svc.searchMembers(admin, { q: ".*" })).total).toBe(4);
    expect((await svc.searchMembers(admin, { q: "ADE.*" })).total).toBe(4); // token ADE, not a regex
    expect((await svc.searchMembers(admin, { q: "a(", field: "lastName" })).total).toBe(0); // "(" matched literally, no regex error
    expect((await svc.searchMembers(admin, { q: "APC2401.*" })).total).toBe(0); // escaped literally
    await expect(svc.searchMembers(admin, { lga: { $ne: null } as unknown as string })).rejects.toThrow();
  });
});

describe("updateMember", () => {
  it("records corrections separately from source data and re-evaluates quality", async () => {
    const before = await Member.findOne({ memberId: "APC240301000001" }).lean();
    expect(before!.quality.flags).toContain("invalid_phone");
    await svc.updateMember(admin, "APC240301000001", { expectedUpdatedAt: before!.updatedAt.toISOString(), reason: "Confirmed with member", changes: { phone: "0803 555 1234", lastName: "smith-jones" } });
    const after = await Member.findOne({ memberId: "APC240301000001" }).lean();
    expect(after!.phone).toBe("08035551234");
    expect(after!.lastName).toBe("SMITH-JONES");
    expect(after!.fullName).toBe("BOLA ADE SMITH-JONES");
    expect(after!.searchTokens).toContain("JONES");
    expect(after!.quality.flags).not.toContain("invalid_phone");
    expect(after!.quality.isComplete).toBe(true);
    expect(after!.correctedFields!.sort()).toEqual(["lastName", "phone"]);
    expect(after!.corrections!.find((c: { field: string }) => c.field === "phone")!.from).toBeNull();
    expect(after!.corrections!.find((c: { field: string }) => c.field === "lastName")!.from).toBe("SMITH");
    expect(await AuditLog.countDocuments({ action: "member.update", targetId: "APC240301000001" })).toBe(1);
  });
  it("rejects stale edits (optimistic concurrency)", async () => {
    await expect(svc.updateMember(admin, "APC240301000002", { expectedUpdatedAt: "2000-01-01T00:00:00.000Z", reason: "stale edit", changes: { firstName: "X" } })).rejects.toThrow(/changed by someone else/);
  });
  it("validates wards against the selected LGA and rejects bad phones", async () => {
    const m = await Member.findOne({ memberId: "APC240301000002" }).lean();
    await expect(svc.updateMember(admin, "APC240301000002", { expectedUpdatedAt: m!.updatedAt.toISOString(), reason: "move ward", changes: { ward: "ISALE ODO" } })).rejects.toThrow(/fix the highlighted/);
    await expect(svc.updateMember(admin, "APC240301000002", { expectedUpdatedAt: m!.updatedAt.toISOString(), reason: "phone", changes: { phone: "12345" } })).rejects.toThrow(/fix the highlighted/);
  });
  it("blocks phone edits for roles that cannot see phones", async () => {
    const m = await Member.findOne({ memberId: "APC240301000002" }).lean();
    await expect(svc.updateMember(viewer, "APC240301000002", { expectedUpdatedAt: m!.updatedAt.toISOString(), reason: "phone change", changes: { phone: "08035550001" } })).rejects.toThrow(/cannot edit phone/);
  });
  it("flags a shared phone created by a correction", async () => {
    const m = await Member.findOne({ memberId: "APC240301000002" }).lean();
    await svc.updateMember(admin, "APC240301000002", { expectedUpdatedAt: m!.updatedAt.toISOString(), reason: "family phone", changes: { phone: "08135795003" } });
    const after = await Member.findOne({ memberId: "APC240301000002" }).lean();
    expect(after!.quality.flags).toContain("shared_phone");
    expect(after!.quality.severity).toBe("warning");
  });
});

describe("upload limits", () => {
  it("rejects large Excel files but accepts CSV files of the same size", async () => {
    const { createUploadJob } = await import("@/lib/services/imports");
    const size = 57 * 1024 * 1024; // the size of the full register workbook
    await expect(createUploadJob(admin, { fileName: "register.xlsx", size })).rejects.toThrow(/Excel files larger than 10 MB/);
    expect((await createUploadJob(admin, { fileName: "small.xlsx", size: 1024 })).totalChunks).toBe(1);
    expect((await createUploadJob(admin, { fileName: "register.csv", size })).totalChunks).toBe(15);
  });
});
