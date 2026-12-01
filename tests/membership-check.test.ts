/** Public membership check, against an in-memory MongoDB with made-up records. */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

let server: MongoMemoryServer;
let svc: typeof import("@/lib/services/membership-check");
let m: typeof import("@/lib/models");
const NOTICE = "A privacy notice for the tests. ".repeat(4);
const token = () => svc.issueToken(Date.now() - 5000);
const form = (o: Record<string, unknown> = {}) => ({ firstName: "Ngozi", lastName: "O'Neil", phone: "08031112222", consent: "on", website: "", token: token(), ...o });
let ipN = 0;
const ip = () => `10.0.0.${++ipN}`;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  Object.assign(process.env, { MONGODB_URI: server.getUri(), MONGODB_DB: "check_test", SESSION_SECRET: "x".repeat(40) });
  await (await import("@/lib/db/connect")).connectDB();
  m = await import("@/lib/models");
  svc = await import("@/lib/services/membership-check");
  await Promise.all([m.Member.syncIndexes(), m.RateLimit.syncIndexes(), m.MembershipCheckStat.syncIndexes()]);
  const { normalizeRow } = await import("@/lib/import/normalize");
  const rows = [
    ["APC240110000001", "NGOZI", "O&#039;NEIL", "08031112222"],
    ["APC240110000002", "TWIN", "SAME", "08033334444"],
    ["APC240110000003", "TWIN", "SAME", "08033334444"],
    ["APC240110000004", "BOLA", "SHARED", "08035556666"],
    ["APC240110000005", "KEMI", "SHARED", "08035556666"],
    ["APC240110000006", "NO", "PHONE", "123"],
    ["APC240110000007", "OLD", "RECORD", "08037778888"],
  ];
  for (const [id, f, l, p] of rows) {
    const r = normalizeRow({ member_id: id, first_name: f, middle_name: "SECRETMIDDLE", last_name: l, home_phone: p, state: "LAGOS", lga: "AGEGE", ward: "ISALE ODO", registration_date: new Date("2026-01-15") });
    if (!r.ok) throw new Error("fixture");
    await m.Member.create({ ...r.member, status: id.endsWith("7") ? "archived" : "active" });
  }
}, 120_000);

beforeEach(async () => {
  await m.RateLimit.deleteMany({});
  await m.MembershipCheckStat.deleteMany({});
  await m.SiteSettings.updateOne({ key: "site" }, { $set: { membershipCheck: { enabled: true, notice: NOTICE } } }, { upsert: true });
});

afterAll(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

it("is off by default, without a notice, and immediately when switched off", async () => {
  await m.SiteSettings.deleteMany({});
  expect(await svc.checkMembership(form(), ip())).toEqual({ kind: "off" });
  await m.SiteSettings.create({ key: "site", membershipCheck: { enabled: true, notice: " " } });
  expect(await svc.checkMembership(form(), ip())).toEqual({ kind: "off" });
});

it("confirms a unique match and reveals only the agreed fields", async () => {
  const r = await svc.checkMembership(form(), ip());
  expect(r).toEqual({ kind: "match", name: "Ngozi O.", lga: "Agege", ward: "Isale Odo", registered: "January 2026" });
  expect(JSON.stringify(r)).not.toMatch(/0803|APC24|NEIL|SECRET/i);
});

it("tolerates case, spacing, curly apostrophes and phone formats", async () => {
  for (const o of [{ firstName: " nGOZI ", lastName: "o’neil" }, { phone: "+234 803 111 2222" }, { phone: "0803-111-2222" }, { phone: "8031112222" }]) expect((await svc.checkMembership(form(o), ip())).kind).toBe("match");
});

it("gives the identical answer whichever part is wrong", async () => {
  const cases = [
    { firstName: "Wrong" },
    { lastName: "Wrong" },
    { phone: "08039990000" },
    { firstName: "O'Neil", lastName: "Ngozi" },
    { firstName: "N" },
    { firstName: ".*", lastName: ".*" },
    { firstName: "Twin", lastName: "Same", phone: "08033334444" }, // two records
    { firstName: "Old", lastName: "Record", phone: "08037778888" }, // archived
  ];
  for (const c of cases) expect(await svc.checkMembership(form(c), ip())).toEqual({ kind: "none" });
});

it("separates members who share a phone, and cannot match a record without one", async () => {
  expect(await svc.checkMembership(form({ firstName: "Kemi", lastName: "Shared", phone: "08035556666" }), ip())).toMatchObject({ kind: "match", name: "Kemi S." });
  expect((await svc.checkMembership(form({ firstName: "No", lastName: "Phone", phone: "123" }), ip())).kind).toBe("invalid");
});

it("requires consent and strings, not query operators", async () => {
  expect(await svc.checkMembership(form({ consent: undefined }), ip())).toMatchObject({ kind: "invalid", fieldErrors: { consent: expect.any(String) } });
  expect((await svc.checkMembership(form({ firstName: { $ne: null } }), ip())).kind).toBe("invalid");
});

it("rejects forged, reused, too-fast and expired tokens, and filled hidden fields", async () => {
  const t = token();
  expect((await svc.checkMembership(form({ token: t }), ip())).kind).toBe("match");
  // built lazily: each check takes 700 ms, so a token made up front would no longer be "too fast"
  const bad: Record<string, () => string> = {
    reused: () => t,
    empty: () => "",
    malformed: () => "a.b.c",
    "wrong signature": () => token().slice(0, -4) + "AAAA",
    "altered time": () => token().replace(/^\d+/, String(Date.now() - 4000)),
    "too fast": () => svc.issueToken(),
    expired: () => svc.issueToken(Date.now() - 2 * 3600_000),
  };
  const got: Record<string, string> = {};
  for (const [name, make] of Object.entries(bad)) got[name] = (await svc.checkMembership(form({ token: make() }), ip())).kind;
  expect(got).toEqual(Object.fromEntries(Object.keys(bad).map((k) => [k, "expired"])));
  expect((await svc.checkMembership(form({ website: "spam" }), ip())).kind).toBe("none");
});

it("limits attempts per network and per phone", async () => {
  const net = ip();
  const kinds: string[] = [];
  for (let i = 0; i < svc.CHECK_LIMITS.perNetwork + 1; i++) kinds.push((await svc.checkMembership(form({ consent: undefined }), net)).kind);
  expect(kinds.at(-2)).toBe("invalid");
  expect(kinds.at(-1)).toBe("limited");
  for (let i = 0; i < svc.CHECK_LIMITS.perPhone; i++) await svc.checkMembership(form({ firstName: `Guess${i}` }), ip());
  // even the right answer is refused once someone has been guessing at this phone
  expect((await svc.checkMembership(form(), ip())).kind).toBe("limited");
}, 60_000);

it("stores nothing that was typed, nor the visitor's address", async () => {
  await svc.checkMembership(form({ firstName: "Uniquename" }), "203.0.113.77");
  await svc.checkMembership(form(), "203.0.113.77");
  const dump: string[] = [];
  for (const c of await mongoose.connection.db!.listCollections().toArray()) if (c.name !== "members") dump.push(JSON.stringify(await mongoose.connection.db!.collection(c.name).find().toArray()));
  expect(dump.join("")).not.toMatch(/uniquename|08031112222|203\.0\.113\.77/i);
  expect(await svc.checkTotals()).toEqual({ matched: 1, unmatched: 1, blocked: 0 });
});

it("answers no faster than the floor, match or not", async () => {
  for (const o of [{}, { firstName: "Wrong" }]) {
    const t0 = Date.now();
    await svc.checkMembership(form(o), ip());
    expect(Date.now() - t0).toBeGreaterThanOrEqual(690);
  }
});

it("with Turnstile on, refuses failed answers without using up the phone's limit", async () => {
  vi.stubEnv("TURNSTILE_SITE_KEY", "site");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  let pass = false;
  vi.stubGlobal("fetch", async () => Response.json({ success: pass }));
  try {
    for (let i = 0; i < svc.CHECK_LIMITS.perPhone + 2; i++) expect(await svc.checkMembership(form({ "cf-turnstile-response": "a" }), ip())).toEqual({ kind: "unverified" });
    expect(await svc.checkMembership(form(), ip())).toEqual({ kind: "unverified" });
    pass = true;
    expect((await svc.checkMembership(form({ "cf-turnstile-response": "a" }), ip())).kind).toBe("match");
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
});
