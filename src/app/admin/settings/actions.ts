"use server";

import { z } from "zod";
import { Types } from "mongoose";
import { revalidatePath, revalidateTag } from "next/cache";
import { actionUser } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { connectDB } from "@/lib/db/connect";
import { Session, SiteSettings } from "@/lib/models";
import { audit } from "@/lib/services/audit";
import { TAGS } from "@/lib/services/public";

const text = (max: number) => z.string().trim().max(max).default("");
const SettingsSchema = z.object({
  contact: z.object({ address: text(300), phone: text(60), email: z.union([z.literal(""), z.string().trim().email().max(120)]).default(""), hours: text(120) }),
  about: z.object({ intro: text(1200), mission: text(1200), vision: text(1200) }),
  publicStats: z.object({ showTotal: z.boolean(), showLgaBreakdown: z.boolean(), showWardCounts: z.boolean(), showTrend: z.boolean() }),
});

export async function saveSiteSettingsAction(input: unknown): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("settings.manage");
    const p = SettingsSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid settings" };
    await connectDB();
    await SiteSettings.updateOne({ key: "site" }, { $set: { ...p.data, updatedBy: new Types.ObjectId(user.id) } }, { upsert: true });
    await audit(user, { action: "settings.update", summary: "Updated public site settings", metadata: { publicStats: p.data.publicStats } });
    revalidateTag(TAGS.settings, "max");
    revalidateTag(TAGS.stats, "max");
    revalidatePath("/", "layout");
    return { ok: true, message: "Settings saved — the public site will update within a few minutes" };
  });
}

const CheckSchema = z.object({ enabled: z.boolean(), notice: z.string().trim().max(2000) });

export async function saveMembershipCheckAction(input: unknown): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("settings.manage");
    const p = CheckSchema.safeParse(input);
    if (!p.success) return { ok: false, error: "Invalid settings" };
    if (p.data.enabled && p.data.notice.length < 80) return { ok: false, error: "Add the approved privacy notice before turning the page on." };
    await connectDB();
    await SiteSettings.updateOne({ key: "site" }, { $set: { membershipCheck: p.data, updatedBy: new Types.ObjectId(user.id) } }, { upsert: true });
    await audit(user, { action: "settings.membership_check", summary: `Public membership check turned ${p.data.enabled ? "ON" : "off"}`, metadata: p.data });
    revalidatePath("/", "layout");
    return { ok: true, message: p.data.enabled ? "The public membership check is on" : "Saved. The public membership check is off" };
  });
}

export async function revokeSessionAction(sessionId: string): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser();
    if (!/^[a-f0-9]{24}$/.test(sessionId)) return { ok: false, error: "Invalid session" };
    if (sessionId === user.sessionId) return { ok: false, error: "Use Logout to end your current session." };
    await connectDB();
    const r = await Session.updateOne({ _id: sessionId, userId: user.id, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
    await audit(user, { action: "auth.session_revoke", summary: "Revoked one of own sessions" });
    revalidatePath("/admin/settings");
    return r.modifiedCount ? { ok: true, message: "Session signed out" } : { ok: false, error: "Session not found" };
  });
}
