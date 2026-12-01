import "server-only";
import crypto from "node:crypto";
import { z } from "zod";
import { connectDB } from "@/lib/db/connect";
import { env } from "@/lib/env";
import { Member, MembershipCheckStat, SiteSettings } from "@/lib/models";
import { normalizePhone, personKey } from "@/lib/import/normalize";
import { rateLimit } from "@/lib/security/rate-limit";
import { turnstilePassed } from "@/lib/security/turnstile";
import { titleCase } from "@/lib/geo/reference";

/**
 * Public self-service membership check. Confirms a record only when first
 * name, last name and registered phone all match exactly one active member.
 * Every other outcome gives the same answer, so the page cannot be used to
 * learn which part was wrong. Nothing typed by the visitor is stored.
 */

export type CheckResult =
  | { kind: "match"; name: string; lga: string; ward: string; registered: string | null }
  | { kind: "none" }
  | { kind: "limited" }
  | { kind: "expired" }
  | { kind: "unverified" }
  | { kind: "off" }
  | { kind: "invalid"; fieldErrors: Record<string, string> };

/** Generous per network: many Nigerian mobile users share one public address. */
export const CHECK_LIMITS = { perNetwork: 20, perPhone: 5, everyone: 2000, windowSeconds: 3600 };
const TOKEN_MIN_MS = 1_500;
const TOKEN_MAX_MS = 60 * 60_000;
const MIN_RESPONSE_MS = 700;

const Input = z.object({
  firstName: z.string().trim().min(1, "Enter your first name").max(60),
  lastName: z.string().trim().min(1, "Enter your last name").max(60),
  phone: z.string().trim().min(1, "Enter your phone number").max(25),
  consent: z.literal("on", { error: "Please confirm before continuing" }),
});

const hmac = (s: string) => crypto.createHmac("sha256", env().SESSION_SECRET).update(`membership-check:${s}`).digest("base64url");

/** Always reads the database: switching the page off must take effect immediately. */
export async function getCheckSettings(): Promise<{ enabled: boolean; notice: string }> {
  await connectDB();
  const s = await SiteSettings.findOne({ key: "site" }, { membershipCheck: 1 }).lean<{ membershipCheck?: { enabled?: boolean; notice?: string } }>();
  const notice = s?.membershipCheck?.notice?.trim() ?? "";
  return { enabled: s?.membershipCheck?.enabled === true && notice.length > 0, notice };
}

/** A signed, single-use form token: stops simple scripts from posting without loading the page. */
export function issueToken(now = Date.now()): string {
  const body = `${now}.${crypto.randomBytes(12).toString("base64url")}`;
  return `${body}.${hmac(`token:${body}`)}`;
}

async function tokenOk(token: string, now: number): Promise<boolean> {
  const [ts, nonce, sig, extra] = token.split(".");
  if (!ts || !nonce || !sig || extra !== undefined) return false;
  const expected = Buffer.from(hmac(`token:${ts}.${nonce}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;
  const age = now - Number(ts);
  if (!(age >= TOKEN_MIN_MS && age <= TOKEN_MAX_MS)) return false;
  // single use: the counter's window far outlasts the token
  return (await rateLimit(`check-token:${nonce}`, 1, 7 * 24 * 3600)).ok;
}

async function count(outcome: "matched" | "unmatched" | "blocked") {
  const day = new Date(Date.now() + 3600_000).toISOString().slice(0, 10); // Lagos is UTC+1
  await MembershipCheckStat.updateOne({ day }, { $inc: { [outcome]: 1 } }, { upsert: true }).catch(() => {});
}

const cleanName = (s: string) => s.replace(/[‘’ʼ`]/g, "'").replace(/\s+/g, " ").trim().toUpperCase();

export function maskName(first: string, last: string): string {
  return `${titleCase(first)} ${last.charAt(0).toUpperCase()}.`;
}

async function run(raw: Record<string, unknown>, ip: string): Promise<CheckResult> {
  if (!(await getCheckSettings()).enabled) return { kind: "off" };
  const { windowSeconds: w } = CHECK_LIMITS;
  // limited first, so blocked traffic cannot use up the limits behind it
  if (!(await rateLimit(`check-net:${hmac(`ip:${ip}`)}`, CHECK_LIMITS.perNetwork, w)).ok) {
    await count("blocked");
    return { kind: "limited" };
  }
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { kind: "invalid", fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const phone = normalizePhone(parsed.data.phone).phone;
  if (!phone) return { kind: "invalid", fieldErrors: { phone: "Enter a Nigerian mobile number, e.g. 08031234567" } };
  if (typeof raw.website !== "string" || raw.website !== "") {
    await count("blocked"); // hidden field that people never see
    return { kind: "none" };
  }
  if (!(await tokenOk(String(raw.token ?? "").slice(0, 200), Date.now()))) return { kind: "expired" };
  // before the shared limits, so robots cannot use them up for real people
  if (!(await turnstilePassed(raw["cf-turnstile-response"]))) {
    await count("blocked");
    return { kind: "unverified" };
  }
  if (!(await rateLimit(`check-phone:${hmac(`phone:${phone}`)}`, CHECK_LIMITS.perPhone, w)).ok || !(await rateLimit("check-all", CHECK_LIMITS.everyone, w)).ok) {
    await count("blocked");
    return { kind: "limited" };
  }

  const key = personKey(cleanName(parsed.data.firstName), cleanName(parsed.data.lastName), phone);
  const found = await Member.find({ personKey: key, status: "active" }, { firstName: 1, lastName: 1, lga: 1, ward: 1, registrationDate: 1, _id: 0 })
    .limit(2)
    .lean<{ firstName: string; lastName: string; lga: string | null; ward: string | null; registrationDate: Date | null }[]>();
  if (found.length !== 1) {
    await count("unmatched");
    return { kind: "none" };
  }
  const m = found[0];
  await count("matched");
  return {
    kind: "match",
    name: maskName(m.firstName, m.lastName),
    lga: m.lga ? titleCase(m.lga) : "Not recorded",
    ward: m.ward ? titleCase(m.ward) : "Not recorded",
    registered: m.registrationDate ? new Intl.DateTimeFormat("en-NG", { month: "long", year: "numeric", timeZone: "UTC" }).format(m.registrationDate) : null,
  };
}

export async function checkMembership(raw: Record<string, unknown>, ip: string): Promise<CheckResult> {
  // a floor on response time hides the difference between match and no match
  const [result] = await Promise.all([run(raw, ip), new Promise((r) => setTimeout(r, MIN_RESPONSE_MS))]);
  return result;
}

export async function checkTotals(days = 30) {
  await connectDB();
  const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  const rows = await MembershipCheckStat.find({ day: { $gte: since } }).lean();
  return rows.reduce((a, r) => ({ matched: a.matched + r.matched, unmatched: a.unmatched + r.unmatched, blocked: a.blocked + r.blocked }), { matched: 0, unmatched: 0, blocked: 0 });
}
