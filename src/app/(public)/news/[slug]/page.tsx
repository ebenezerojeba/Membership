import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Container } from "@/components/public/sections";
import { getNewsBySlug } from "@/lib/services/public";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = await getNewsBySlug((await params).slug);
  return post ? { title: post.title, description: post.excerpt } : { title: "Not found" };
}

export default async function NewsArticle({ params }: { params: Promise<{ slug: string }> }) {
  const post = await getNewsBySlug((await params).slug);
  if (!post) notFound();
  return (
    <article className="py-16">
      <Container className="max-w-3xl">
        <Link href="/news" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
          <ArrowLeft className="size-4" /> All announcements
        </Link>
        <p className="mt-8 text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{post.category}</p>
        <h1 className="mt-3 font-display text-4xl font-semibold leading-tight sm:text-5xl">{post.title}</h1>
        <p className="mt-4 text-sm text-muted-foreground">{formatDate(post.publishedAt, { dateStyle: "full" })}</p>
        {post.excerpt && <p className="mt-8 border-l-4 border-primary pl-5 text-lg leading-relaxed text-foreground">{post.excerpt}</p>}
        <div className="prose-civic mt-8 text-[16px] text-foreground/90">
          {post.body.split(/\n{2,}/).map((para, i) =>
            para.startsWith("## ") ? <h2 key={i}>{para.slice(3)}</h2> : <p key={i}>{para}</p>,
          )}
        </div>
      </Container>
    </article>
  );
}
