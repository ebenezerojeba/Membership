import "server-only";

/**
 * Cloudflare Turnstile. Not used until a key is set; once any key is set a
 * check must pass, and every problem (one key missing, Cloudflare unreachable,
 * reused or expired answer) counts as a failure. Only the visitor's answer to
 * the challenge is sent: never what they typed, and not their IP address.
 */
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 6_000;

const read = (k: string) => process.env[k]?.trim() || null;

export function turnstileConfig(): { required: boolean; siteKey: string | null } {
  const siteKey = read("TURNSTILE_SITE_KEY");
  return { required: !!(siteKey || read("TURNSTILE_SECRET_KEY")), siteKey };
}

export async function turnstilePassed(response: unknown): Promise<boolean> {
  const { required, siteKey } = turnstileConfig();
  if (!required) return true;
  const secret = read("TURNSTILE_SECRET_KEY");
  if (!secret || !siteKey) {
    console.error("[turnstile] only one of the two keys is set");
    return false;
  }
  if (typeof response !== "string" || !response || response.length > 2048) return false;
  try {
    const r = await fetch(VERIFY_URL, { method: "POST", body: new URLSearchParams({ secret, response }), signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
    const data: { success?: unknown; "error-codes"?: string[] } = await r.json();
    // a wrong secret would silently block everyone, so leave a trace for the administrator
    if (data["error-codes"]?.some((c) => c.includes("secret"))) console.error("[turnstile] Cloudflare rejected the secret key");
    return data.success === true;
  } catch (e) {
    console.error("[turnstile] verification unavailable:", e instanceof Error ? e.name : "error");
    return false;
  }
}
