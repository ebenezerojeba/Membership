import { HttpError } from "@/lib/auth/guard";

export type ActionResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };

/** Normalises errors from server actions into a result the client can show. */
export async function wrap(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return { ok: false, error: e.message };
    // Next.js signals redirect()/notFound() with errors carrying a digest — let them propagate
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error(e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
