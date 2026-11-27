import type { Metadata } from "next";
import Link from "next/link";
import { Newspaper } from "lucide-react";
import { Container, PageHero, EmptyNotice } from "@/components/public/sections";
import { getPublishedNews } from "@/lib/services/public";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "News & announcements" };
export const dynamic = "force-dynamic";

export default async function NewsPage() {
  const news = await getPublishedNews(50);
  const [lead, ...rest] = news;
  return (
    <>
      <PageHero eyebrow="Newsroom" title="News & announcements" lead="Official updates from the APC Lagos State secretariat." />
      <section className="py-14">
        <Container>
          {!lead ? (
            <EmptyNotice icon={<Newspaper />} title="No announcements yet" body="Official news and announcements will be published here." />
          ) : (
            <>
              <Link href={`/news/${lead.slug}`} className="group grid gap-6 rounded-3xl border border-border bg-card p-8 transition-shadow hover:shadow-raised md:grid-cols-[1fr_1.4fr] md:p-10">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{lead.category}</span>
                  <p className="mt-2 text-sm text-muted-foreground">{formatDate(lead.publishedAt, { dateStyle: "long" })}</p>
                </div>
                <div>
                  <h2 className="font-display text-3xl font-semibold leading-tight group-hover:text-primary">{lead.title}</h2>
                  <p className="mt-4 leading-relaxed text-muted-foreground">{lead.excerpt}</p>
                </div>
              </Link>
              <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {rest.map((n) => (
                  <Link key={n.id} href={`/news/${n.slug}`} className="group flex flex-col rounded-2xl border border-border bg-card p-6 transition-shadow hover:shadow-raised">
                    <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{n.category}</span>
                    <h3 className="mt-3 font-display text-xl font-semibold leading-snug group-hover:text-primary">{n.title}</h3>
                    <p className="mt-3 line-clamp-3 text-sm text-muted-foreground">{n.excerpt}</p>
                    <span className="mt-auto pt-5 text-xs text-muted-foreground">{formatDate(n.publishedAt, { dateStyle: "long" })}</span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </Container>
      </section>
    </>
  );
}
