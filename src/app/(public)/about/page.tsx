import type { Metadata } from "next";
import Link from "next/link";
import { Target, Eye, UserRound } from "lucide-react";
import { Container, PageHero, SectionHeading, EmptyNotice } from "@/components/public/sections";
import { getPublishedLeaders, getSiteSettings } from "@/lib/services/public";
import { ORG_BACKGROUND, PLATFORM_PURPOSE } from "@/lib/content/org";
import { initials } from "@/lib/utils";

const withoutTitle = (name: string) => name.replace(/^((hon|mrs?|ms|miss|barr|chief|dr|dcns?|alhaja?|prof|engr)\.?\s+|\((mrs|ms|dr)\.?\)\s+)+/i, "");

export const metadata: Metadata = { title: "About", description: "About the All Progressives Congress, Lagos State chapter." };
export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const [settings, leaders] = await Promise.all([getSiteSettings(), getPublishedLeaders()]);
  const { about } = settings;
  return (
    <>
      <PageHero eyebrow="About" title="The All Progressives Congress in Lagos State" lead={about.intro || PLATFORM_PURPOSE} />
      <section className="py-20">
        <Container className="grid gap-12 lg:grid-cols-[1fr_1.3fr]">
          <SectionHeading eyebrow="Organisation overview" title="Our history" />
          <div className="space-y-5 text-base leading-relaxed text-muted-foreground">
            {ORG_BACKGROUND.map((p) => (
              <p key={p.slice(0, 24)}>{p}</p>
            ))}
            <p>
              <Link href="/constitution" className="font-semibold text-primary hover:underline">Read the party constitution: aims, membership and organisation</Link>
            </p>
          </div>
        </Container>
      </section>

      <section className="border-y border-border bg-card py-20">
        <Container className="grid gap-6 md:grid-cols-2">
          {[
            { icon: Target, title: "Mission", text: about.mission },
            { icon: Eye, title: "Vision", text: about.vision },
          ].map((b) => (
            <div key={b.title} className="rounded-2xl border border-border bg-paper p-8">
              <b.icon className="size-6 text-primary" />
              <h3 className="mt-5 font-display text-2xl font-semibold">{b.title}</h3>
              <p className="mt-3 leading-relaxed text-muted-foreground">{b.text || `The chapter's official ${b.title.toLowerCase()} statement will be published here by the secretariat.`}</p>
            </div>
          ))}
        </Container>
      </section>

      <section className="py-20">
        <Container>
          <SectionHeading eyebrow="Leadership" title="State executive" lead="Officers of the Lagos State chapter, as published by the secretariat." />
          <div className="mt-10">
            {leaders.length ? (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {leaders.map((l) => (
                  <div key={l.id} className="rounded-2xl border border-border bg-card p-6">
                    <div className="flex items-center gap-4">
                      <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft font-display text-xl font-semibold text-primary-strong">{initials(withoutTitle(l.name))}</span>
                      <div>
                        <p className="font-semibold">{l.name}</p>
                        <p className="text-sm text-primary">{l.position}</p>
                      </div>
                    </div>
                    {l.bio && <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{l.bio}</p>}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyNotice icon={<UserRound />} title="Leadership roster pending" body="The verified list of state executive officers will be published here by the secretariat." />
            )}
          </div>
        </Container>
      </section>
    </>
  );
}
