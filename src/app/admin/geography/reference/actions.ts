"use server";

import { z } from "zod";
import { Types } from "mongoose";
import { revalidatePath, revalidateTag } from "next/cache";
import { actionUser } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { connectDB } from "@/lib/db/connect";
import { GeographicReference } from "@/lib/models";
import { audit } from "@/lib/services/audit";
import { TAGS } from "@/lib/services/public";
import { findLga, slugify } from "@/lib/geo/reference";

const StatusSchema = z.object({ ids: z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(100), status: z.enum(["verified", "pending_verification", "rejected"]), note: z.string().max(500).optional() });

export async function setLcdaStatusAction(input: unknown): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("geo.manage");
    const p = StatusSchema.parse(input);
    await connectDB();
    const res = await GeographicReference.updateMany(
      { _id: { $in: p.ids.map((i) => new Types.ObjectId(i)) }, type: "lcda" },
      { $set: { verificationStatus: p.status, ...(p.status === "verified" ? { verifiedBy: new Types.ObjectId(user.id), verifiedAt: new Date() } : {}), ...(p.note ? { notes: p.note } : {}) } },
    );
    await audit(user, { action: "geo.lcda_status", summary: `Set ${res.modifiedCount} LCDA(s) to ${p.status}`, metadata: { ids: p.ids, note: p.note } });
    revalidateTag(TAGS.geo, "max");
    revalidatePath("/admin/geography", "layout");
    return { ok: true, message: `${res.modifiedCount} LCDA${res.modifiedCount === 1 ? "" : "s"} updated` };
  });
}

const UpsertSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/).optional(),
  name: z.string().trim().min(2).max(80),
  parentLga: z.string().trim(),
  source: z.string().trim().max(300).optional(),
});

export async function saveLcdaAction(input: unknown): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("geo.manage");
    const p = UpsertSchema.parse(input);
    const lga = findLga(p.parentLga);
    if (!lga) return { ok: false, error: "Choose a valid parent LGA" };
    await connectDB();
    const doc = { type: "lcda", name: p.name, displayName: p.name, slug: slugify(p.name), parentLga: lga.name, verificationStatus: "pending_verification", ...(p.source ? { source: p.source } : {}) };
    if (p.id) await GeographicReference.updateOne({ _id: p.id, type: "lcda" }, { $set: doc });
    else await GeographicReference.create(doc);
    await audit(user, { action: p.id ? "geo.lcda_update" : "geo.lcda_create", summary: `${p.id ? "Updated" : "Added"} LCDA ${p.name} (${lga.name}) — pending verification` });
    revalidateTag(TAGS.geo, "max");
    revalidatePath("/admin/geography/reference");
    return { ok: true, message: "Saved. The entry must be verified before it is published." };
  });
}
