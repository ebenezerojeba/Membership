"use server";

import { z } from "zod";
import { Types } from "mongoose";
import { revalidatePath, revalidateTag } from "next/cache";
import { actionUser } from "@/lib/auth/guard";
import { wrap, type ActionResult } from "@/lib/action-result";
import { connectDB } from "@/lib/db/connect";
import { Leader, NewsPost } from "@/lib/models";
import { audit } from "@/lib/services/audit";
import { TAGS } from "@/lib/services/public";
import { slugify } from "@/lib/geo/reference";

const oid = z.string().regex(/^[a-f0-9]{24}$/);

const NewsSchema = z.object({
  id: oid.optional(),
  title: z.string().trim().min(4, "Title is too short").max(160),
  category: z.string().trim().min(2).max(40),
  excerpt: z.string().trim().max(400).default(""),
  body: z.string().trim().max(20000).default(""),
  status: z.enum(["draft", "published"]),
});

export async function saveNewsAction(input: unknown): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("content.manage");
    const p = NewsSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    await connectDB();
    const { id, ...data } = p.data;
    const existing = id ? await NewsPost.findById(id) : null;
    if (id && !existing) return { ok: false, error: "Post not found" };
    let slug = existing?.slug ?? slugify(data.title).slice(0, 80);
    if (!existing) {
      let n = 1;
      while (await NewsPost.exists({ slug })) slug = `${slugify(data.title).slice(0, 74)}-${++n}`;
    }
    const publishedAt = data.status === "published" ? (existing?.publishedAt ?? new Date()) : existing?.publishedAt;
    if (existing) await NewsPost.updateOne({ _id: existing._id }, { $set: { ...data, publishedAt } });
    else await NewsPost.create({ ...data, slug, publishedAt, authorId: new Types.ObjectId(user.id), authorName: user.name });
    await audit(user, { action: existing ? "content.news_update" : "content.news_create", targetType: "NewsPost", targetId: slug, summary: `${existing ? "Updated" : "Created"} “${data.title}” (${data.status})` });
    revalidateTag(TAGS.news, "max");
    revalidatePath("/admin/content");
    return { ok: true, message: data.status === "published" ? "Published" : "Saved as draft" };
  });
}

export async function deleteNewsAction(id: string): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("content.manage");
    if (!oid.safeParse(id).success) return { ok: false, error: "Invalid id" };
    await connectDB();
    const p = await NewsPost.findByIdAndDelete(id);
    if (p) await audit(user, { action: "content.news_delete", targetType: "NewsPost", targetId: p.slug, summary: `Deleted “${p.title}”` });
    revalidateTag(TAGS.news, "max");
    revalidatePath("/admin/content");
    return { ok: true, message: "Deleted" };
  });
}

const LeaderSchema = z.object({
  id: oid.optional(),
  name: z.string().trim().min(3).max(120),
  position: z.string().trim().min(2).max(120),
  bio: z.string().trim().max(1200).default(""),
  order: z.coerce.number().int().min(0).max(999).default(0),
  published: z.boolean(),
});

export async function saveLeaderAction(input: unknown): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("content.manage");
    const p = LeaderSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    await connectDB();
    const { id, ...data } = p.data;
    const verification = data.published ? { verifiedBy: new Types.ObjectId(user.id), verifiedAt: new Date() } : {};
    if (id) await Leader.updateOne({ _id: id }, { $set: { ...data, ...verification } });
    else await Leader.create({ ...data, ...verification });
    await audit(user, { action: id ? "content.leader_update" : "content.leader_create", summary: `${id ? "Updated" : "Added"} leader ${data.name} — ${data.position}${data.published ? " (published, verified)" : ""}` });
    revalidateTag(TAGS.leaders, "max");
    revalidatePath("/admin/content");
    return { ok: true, message: "Saved" };
  });
}

export async function deleteLeaderAction(id: string): Promise<ActionResult> {
  return wrap(async () => {
    const user = await actionUser("content.manage");
    if (!oid.safeParse(id).success) return { ok: false, error: "Invalid id" };
    await connectDB();
    const l = await Leader.findByIdAndDelete(id);
    if (l) await audit(user, { action: "content.leader_delete", summary: `Removed leader ${l.name}` });
    revalidateTag(TAGS.leaders, "max");
    revalidatePath("/admin/content");
    return { ok: true, message: "Removed" };
  });
}
