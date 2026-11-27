import fs from "node:fs";
import path from "node:path";
import dns from "node:dns";
import mongoose from "mongoose";

/** Loads .env.local / .env for CLI scripts (Next.js does this for the app). */
export function loadEnv() {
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
  // Node's resolver can fail on Atlas SRV lookups behind some home/ISP routers on Windows
  // (querySrv EBADRESP). CLI scripts use public resolvers; override with SCRIPT_DNS_SERVERS.
  const servers = (process.env.SCRIPT_DNS_SERVERS ?? "1.1.1.1,8.8.8.8").split(",").map((x) => x.trim()).filter(Boolean);
  if (servers.length && process.env.SCRIPT_DNS_SERVERS !== "system") dns.setServers(servers);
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
