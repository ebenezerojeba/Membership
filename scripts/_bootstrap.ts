import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";
import mongoose from "mongoose";

/** Loads .env.local / .env for CLI scripts (Next.js does this for the app). */
export async function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const p = path.resolve(process.cwd(), f);
    if (fs.existsSync(p)) {
      try {
        process.loadEnvFile(p);
      } catch {
        /* ignore malformed file; env() validation will report missing values */
      }
    }
  }
  await pickDns();
}

/**
 * Node's resolver fails on Atlas SRV lookups on some networks, and which public
 * resolver is reachable varies. Use the first one that answers both lookups the
 * MongoDB driver makes. SCRIPT_DNS_SERVERS (comma-separated) is tried first.
 */
async function pickDns() {
  const host = process.env.MONGODB_URI?.match(/^mongodb\+srv:\/\/(?:[^@/]*@)?([^/?]+)/)?.[1];
  if (!host) return;
  const custom = process.env.SCRIPT_DNS_SERVERS;
  const original = dns.getServers();
  const candidates = [...(custom && custom !== "system" ? [custom.split(",").map((x) => x.trim()).filter(Boolean)] : []), original, ["9.9.9.9"], ["1.1.1.1"], ["8.8.8.8"]];
  for (const servers of candidates) {
    try {
      const r = new dns.promises.Resolver({ timeout: 4000, tries: 1 });
      r.setServers(servers);
      await r.resolveSrv(`_mongodb._tcp.${host}`);
      await r.resolveTxt(host).catch((e: NodeJS.ErrnoException) => {
        if (e.code !== "ENODATA" && e.code !== "ENOTFOUND") throw e;
      });
      dns.setServers(servers);
      return;
    } catch {
      /* try the next resolver */
    }
  }
  console.error("Could not look up the Atlas address with any DNS server. Check your internet connection or set SCRIPT_DNS_SERVERS.");
}

export function arg(name: string): string | undefined {
  const i = process.argv.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i === -1) return undefined;
  const a = process.argv[i];
  if (a.includes("=")) return a.slice(a.indexOf("=") + 1);
  const next = process.argv[i + 1];
  return next && !next.startsWith("--") ? next : "true";
}

export function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

export async function shutdown(code = 0) {
  await mongoose.disconnect().catch(() => {});
  process.exit(code);
}

export function fmt(n: number) {
  return n.toLocaleString("en-NG");
}
