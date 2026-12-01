/** Turnstile rules. Cloudflare is replaced by a stub; no network. */
import { afterEach, expect, it, vi } from "vitest";
import { turnstileConfig, turnstilePassed } from "@/lib/security/turnstile";

const keys = (site?: string, secret?: string) => {
  vi.stubEnv("TURNSTILE_SITE_KEY", site ?? "");
  vi.stubEnv("TURNSTILE_SECRET_KEY", secret ?? "");
};
const cloudflare = (f: () => Promise<unknown>) => {
  const s = vi.fn(f);
  vi.stubGlobal("fetch", s);
  return s;
};
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("is not required and calls nobody when no key is set", async () => {
  keys();
  const f = cloudflare(async () => Response.json({ success: false }));
  expect(turnstileConfig()).toEqual({ required: false, siteKey: null });
  expect(await turnstilePassed(undefined)).toBe(true);
  expect(f).not.toHaveBeenCalled();
});

for (const [site, secret] of [["site", ""], ["", "secret"], ["site", "  "]]) {
  it(`refuses everything when only one key is set (${site || "-"}/${secret.trim() || "-"})`, async () => {
    keys(site, secret);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = cloudflare(async () => Response.json({ success: true }));
    expect(await turnstilePassed("answer")).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
}

it("refuses missing, oversized and non-text answers without calling Cloudflare", async () => {
  keys("site", "secret");
  const f = cloudflare(async () => Response.json({ success: true }));
  for (const bad of [undefined, "", "x".repeat(2049), new File([], "a"), 5]) expect(await turnstilePassed(bad)).toBe(false);
  expect(f).not.toHaveBeenCalled();
});

it("accepts only an explicit success, and sends nothing but the secret and the answer", async () => {
  keys("site", "secret");
  const f = cloudflare(async () => Response.json({ success: true }));
  expect(await turnstilePassed("answer")).toBe(true);
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
  expect(String(init.body)).toBe("secret=secret&response=answer");
  for (const body of [{ success: false, "error-codes": ["timeout-or-duplicate"] }, { success: "true" }, {}]) {
    cloudflare(async () => Response.json(body));
    expect(await turnstilePassed("answer")).toBe(false);
  }
});

it("refuses when Cloudflare is unreachable or answers with rubbish", async () => {
  keys("site", "secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  cloudflare(async () => { throw new TypeError("network"); });
  expect(await turnstilePassed("answer")).toBe(false);
  cloudflare(async () => new Response("<html>"));
  expect(await turnstilePassed("answer")).toBe(false);
});
