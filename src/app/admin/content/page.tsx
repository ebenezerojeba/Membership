import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { Leader, NewsPost } from "@/lib/models";
import { PageHeader } from "@/components/admin/page-header";
import { ContentManager } from "./content-manager";

export const metadata: Metadata = { title: "News & Content" };

export default async function ContentPage() {
  await requireUser("content.manage");
  await connectDB();
  const [news, leaders] = await Promise.all([NewsPost.find().sort({ createdAt: -1 }).limit(200).lean(), Leader.find().sort({ order: 1, name: 1 }).lean()]);
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Public website" title="News & Content" description="Announcements and verified leadership information for the public website." />
      <ContentManager
        news={news.map((n) => ({
          id: n._id.toString(),
          title: n.title,
          slug: n.slug,
          category: n.category,
          excerpt: n.excerpt,
          body: n.body,
          status: n.status as "draft" | "published",
          publishedAt: n.publishedAt?.toISOString() ?? null,
          authorName: n.authorName ?? null,
        }))}
        leaders={leaders.map((l) => ({ id: l._id.toString(), name: l.name, position: l.position, bio: l.bio, order: l.order, published: l.published }))}
      />
    </div>
  );
}
