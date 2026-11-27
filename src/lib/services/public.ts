import "server-only";
import { unstable_cache } from "next/cache";
import { connectDB } from "@/lib/db/connect";
import { GeographicReference, Leader, NewsPost, SiteSettings, StatsSnapshot } from "@/lib/models";
import type { Stats } from "@/lib/analytics/compute";

/**
 * Public data access. Only aggregate, non-personal figures leave this module:
 * no member IDs, names or phone numbers are ever returned.
 */

export type PublicSettings = {
  contact: { address: string; phone: string; email: string; hours: string };
  about: { intro: string; mission: string; vision: string };
  publicStats: { showTotal: boolean; showLgaBreakdown: boolean; showWardCounts: boolean; showTrend: boolean };
};

const DEFAULT_SETTINGS: PublicSettings = {
  contact: { address: "", phone: "", email: "", hours: "" },
  about: { intro: "", mission: "", vision: "" },
  publicStats: { showTotal: true, showLgaBreakdown: true, showWardCounts: false, showTrend: true },
};

export const TAGS = { stats: "public-stats", settings: "site-settings", news: "news", leaders: "leaders", geo: "geo-reference" } as const;

export const getSiteSettings = unstable_cache(
  async (): Promise<PublicSettings> => {
    await connectDB();
    const s = await SiteSettings.findOne({ key: "site" }).lean<PublicSettings>();
    return {
      contact: { ...DEFAULT_SETTINGS.contact, ...(s?.contact ?? {}) },
      about: { ...DEFAULT_SETTINGS.about, ...(s?.about ?? {}) },
      publicStats: { ...DEFAULT_SETTINGS.publicStats, ...(s?.publicStats ?? {}) },
    };
  },
  ["site-settings"],
  { tags: [TAGS.settings], revalidate: 600 },
);

export type PublicStats = {
  computedAt: string | null;
  total: number | null;
  lgasCovered: number;
  wardsCovered: number;
  byLga: { lga: string; code: string | null; count: number | null; wards: number }[];
  byWard: { lga: string; ward: string; count: number }[] | null;
  byMonth: { month: string; count: number }[] | null;
  dateRange: { min: string | null; max: string | null };
};

export const getPublicStats = unstable_cache(
  async (): Promise<PublicStats> => {
    await connectDB();
    const [snap, settings] = await Promise.all([StatsSnapshot.findOne({ key: "global" }).lean<{ computedAt: Date; data: Stats }>(), getSiteSettings()]);
    const p = settings.publicStats;
    if (!snap) return { computedAt: null, total: null, lgasCovered: 0, wardsCovered: 0, byLga: [], byWard: null, byMonth: null, dateRange: { min: null, max: null } };
    const d = snap.data;
    return {
      computedAt: snap.computedAt.toISOString(),
      total: p.showTotal ? d.totals.members : null,
      lgasCovered: d.geography.lgasWithMembers,
      wardsCovered: d.geography.wardsWithMembers,
      byLga: d.byLga.filter((l) => l.code).map((l) => ({ lga: l.lga, code: l.code, count: p.showLgaBreakdown ? l.count : null, wards: l.wards })),
      byWard: p.showWardCounts ? d.byWard.filter((w) => w.code).map((w) => ({ lga: w.lga, ward: w.ward, count: w.count })) : null,
      byMonth: p.showTrend ? d.byMonth : null,
      dateRange: p.showTrend ? d.dateRange : { min: null, max: null },
    };
  },
  ["public-stats"],
  { tags: [TAGS.stats, TAGS.settings], revalidate: 300 },
);

export type PublicNews = { id: string; title: string; slug: string; excerpt: string; body: string; category: string; publishedAt: string | null };

export const getPublishedNews = unstable_cache(
  async (limit = 20): Promise<PublicNews[]> => {
    await connectDB();
    const rows = await NewsPost.find({ status: "published" }).sort({ publishedAt: -1 }).limit(limit).lean();
    return rows.map((r) => ({ id: r._id.toString(), title: r.title, slug: r.slug, excerpt: r.excerpt, body: r.body, category: r.category, publishedAt: r.publishedAt?.toISOString() ?? null }));
  },
  ["published-news"],
  { tags: [TAGS.news], revalidate: 300 },
);

export const getNewsBySlug = unstable_cache(
  async (slug: string): Promise<PublicNews | null> => {
    await connectDB();
    const r = await NewsPost.findOne({ slug, status: "published" }).lean();
    if (!r) return null;
    return { id: r._id.toString(), title: r.title, slug: r.slug, excerpt: r.excerpt, body: r.body, category: r.category, publishedAt: r.publishedAt?.toISOString() ?? null };
  },
  ["news-by-slug"],
  { tags: [TAGS.news], revalidate: 300 },
);

export const getPublishedLeaders = unstable_cache(
  async () => {
    await connectDB();
    const rows = await Leader.find({ published: true }).sort({ order: 1, name: 1 }).lean();
    return rows.map((r) => ({ id: r._id.toString(), name: r.name, position: r.position, bio: r.bio }));
  },
  ["published-leaders"],
  { tags: [TAGS.leaders], revalidate: 600 },
);

export const getVerifiedLcdas = unstable_cache(
  async () => {
    await connectDB();
    const rows = await GeographicReference.find({ type: "lcda", verificationStatus: "verified" }).sort({ parentLga: 1, name: 1 }).lean();
    return rows.map((r) => ({ name: r.name, slug: r.slug, parentLga: r.parentLga ?? "" }));
  },
  ["verified-lcdas"],
  { tags: [TAGS.geo], revalidate: 600 },
);
