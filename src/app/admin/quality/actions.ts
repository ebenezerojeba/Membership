"use server";

import { Types } from "mongoose";
import { revalidatePath } from "next/cache";
import { actionUser } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { connectDB } from "@/lib/db/connect";
import { ImportRowError, Member } from "@/lib/models";
import { audit } from "@/lib/services/audit";
import { recomputeSeverity, scanDuplicates } from "@/lib/analytics/compute";
import { refreshStats } from "@/lib/services/stats";
import { QUALITY_FLAGS, type QualityFlag } from "@/lib/import/normalize";

export async function scanDuplicatesAction(): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("quality.resolve");
    await connectDB();
    const r = await scanDuplicates();
    await refreshStats();
    await audit(user, { action: "quality.scan", summary: `Duplicate scan: ${r.sharedPhone} shared-phone and ${r.possibleDuplicate} possible-duplicate records flagged` });
    revalidatePath("/admin/quality");
    return { ok: true, message: `Scan complete — ${r.sharedPhone} shared-phone and ${r.possibleDuplicate} possible-duplicate records flagged` };
  });
}

/** Marks a warning flag as reviewed on every record that carries it (records stay unchanged). */
export async function acknowledgeFlagEverywhereAction(flag: string): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("quality.resolve");
    if (!(flag in QUALITY_FLAGS) || QUALITY_FLAGS[flag as QualityFlag] !== "warning") return { ok: false, error: "Only warning flags can be acknowledged" };
    await connectDB();
    const r = await Member.updateMany(
      { "quality.flags": flag, "quality.acknowledged": { $ne: flag } },
      { $addToSet: { "quality.acknowledged": flag }, $set: { "quality.reviewedAt": new Date(), "quality.reviewedBy": new Types.ObjectId(user.id) } },
    );
    await recomputeSeverity({ "quality.flags": flag });
    await refreshStats();
    await audit(user, { action: "quality.acknowledge_bulk", summary: `Acknowledged “${flag}” on ${r.modifiedCount} records` });
    revalidatePath("/admin/quality");
    return { ok: true, message: `${r.modifiedCount.toLocaleString()} records marked as reviewed` };
  });
}

export async function setQuarantineStatusAction(id: string, status: "reviewed" | "dismissed" | "open"): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("quality.resolve");
    if (!/^[a-f0-9]{24}$/.test(id) || !["reviewed", "dismissed", "open"].includes(status)) return { ok: false, error: "Invalid request" };
    await connectDB();
    await ImportRowError.updateOne({ _id: id }, { $set: { status, reviewedBy: new Types.ObjectId(user.id), reviewedAt: new Date() } });
    await audit(user, { action: "quality.quarantine_status", targetType: "ImportRowError", targetId: id, summary: `Quarantined row marked ${status}` });
    revalidatePath("/admin/quality");
    return { ok: true, message: `Marked ${status}` };
  });
}
