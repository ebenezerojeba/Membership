import bcrypt from "bcryptjs";
import crypto from "node:crypto";

const COST = 12;

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

let dummyHash: Promise<string> | null = null;
/** Compare against a real hash of a random value so unknown emails take as long as known ones. */
export async function verifyAgainstDummy(plain: string): Promise<false> {
  dummyHash ??= bcrypt.hash(crypto.randomBytes(16).toString("hex"), COST);
  await bcrypt.compare(plain, await dummyHash);
  return false;
}

export function passwordProblems(pw: string, context: string[] = []): string[] {
  const problems: string[] = [];
  if (pw.length < 12) problems.push("at least 12 characters");
  if (pw.length > 128) problems.push("at most 128 characters");
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) problems.push("upper- and lower-case letters");
  if (!/\d/.test(pw)) problems.push("a number");
  if (!/[^A-Za-z0-9]/.test(pw)) problems.push("a symbol");
  const lower = pw.toLowerCase();
  for (const c of context) {
    const part = c.toLowerCase().split("@")[0];
    if (part.length >= 4 && lower.includes(part)) {
      problems.push("no part of your name or email");
      break;
    }
  }
  if (/^(password|apclagos|welcome|admin)/i.test(pw)) problems.push("not a common password");
  return problems;
}

/** Generates a strong temporary password that satisfies the policy. */
export function generateTemporaryPassword(): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%*-_=+?"];
  const all = sets.join("");
  const chars = sets.map((s) => s[crypto.randomInt(s.length)]);
  while (chars.length < 18) chars.push(all[crypto.randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
