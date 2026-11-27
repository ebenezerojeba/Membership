"use server";

import { revalidatePath } from "next/cache";
import { actionUser, HttpError } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { MemberUpdateSchema } from "@/lib/validation/members";
import { updateMember, acknowledgeFlags } from "@/lib/services/members";

export type UpdateResult = ActionResult & { fieldErrors?: Record<string, string> };

export async function updateMemberAction(memberId: string, input: unknown): Promise<UpdateResult> {
  try {
    const user = await actionUser("members.update");
    const parsed = MemberUpdateSchema.safeParse(input);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const i of parsed.error.issues) fieldErrors[String(i.path[i.path.length - 1])] = i.message;
      return { ok: false, error: "Please fix the highlighted fields.", fieldErrors };
    }
    const r = await updateMember(user, memberId, parsed.data);
    revalidatePath(`/admin/members/${memberId}`);
    return { ok: true, message: r.changed ? `Saved ${r.changed} correction${r.changed > 1 ? "s" : ""}` : "No changes to save" };
  } catch (e) {
    if (e instanceof HttpError) return { ok: false, error: e.message, fieldErrors: (e as HttpError & { fieldErrors?: Record<string, string> }).fieldErrors };
    console.error(e);
    return { ok: false, error: "Could not save the correction." };
  }
}

export async function acknowledgeAction(memberId: string, flags: string[], note: string): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("quality.resolve");
    if (!Array.isArray(flags) || flags.some((f) => typeof f !== "string")) return { ok: false, error: "Invalid request" };
    await acknowledgeFlags(user, memberId, flags.slice(0, 20), String(note ?? "").slice(0, 500));
    revalidatePath(`/admin/members/${memberId}`);
    return { ok: true, message: "Marked as reviewed" };
  });
}
