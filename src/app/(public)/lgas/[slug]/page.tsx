import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Container, PageHero } from "@/components/public/sections";
import { Card, Badge } from "@/components/ui/primitives";
import { LagosMap } from "@/components/charts/lagos-map";
import { getPublicStats, getVerifiedLcdas } from "@/lib/services/public";
import { LGAS, WARDS_BY_LGA, lgaBySlug, titleCase } from "@/lib/geo/reference";
import { formatNumber, formatPercent } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const lga = lgaBySlug((await params).slug);
  return { title: lga ? `${lga.displayName} LGA` : "LGA not found" };
}

export default async function LgaPage({ params }: { params: Promise<{ slug: string }> }) {
  const lga = lgaBySlug((await params).slug);
  if (!lga) notFound();
  const [stats, lcdas] = await Promise.all([getPublicStats(), getVerifiedLcdas()]);
  const stat = stats.byLga.find((l) => l.lga === lga.name);
  const wardCounts = new Map((stats.byWard ?? []).filter((w) => w.lga === lga.name).map((w) => [w.ward, w.count]));
  const wards = WARDS_BY_LGA[lga.name] ?? [];
  const childLcdas = lcdas.filter((c) => c.parentLga === lga.name);
  const rank = [...stats.byLga].sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).findIndex((l) => l.lga === lga.name) + 1;

  return (
    <>
      <PageHero eyebrow={`Local Government Area · ${lga.code}`} title={lga.displayName}>
        <div className="mt-8 flex flex-wrap gap-8">
          <HeroStat label="Registered members" value={stat?.count != null ? formatNumber(stat.count) : "—"} />
          <HeroStat label="Share of Lagos" value={stat?.count != null && stats.total ? formatPercent(stat.count, stats.total) : "—"} />
          <HeroStat label="Wards" value={String(wards.length)} />
          {stat?.count != null && rank > 0 && <HeroStat label="Rank by membership" value={`${rank} of 20`} />}
        </div>
      </PageHero>
      <section className="py-14">
        <Container className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
          <Card className="p-5">
            <LagosMap
              values={Object.fromEntries(stats.byLga.map((l) => [l.lga, l.count]))}
              labels={Object.fromEntries(LGAS.map((l) => [l.name, l.displayName]))}
              hrefs={Object.fromEntries(LGAS.map((l) => [l.name, `/lgas/${l.slug}`]))}
              selected={lga.name}
            />
            {childLcdas.length > 0 && (
              <div className="mt-6 border-t border-border pt-5">
                <h3 className="text-sm font-semibold">Local Council Development Areas</h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  {childLcdas.map((c) => (
                    <Badge key={c.slug} variant="outline" className="normal-case tracking-normal text-foreground">
                      {c.name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </Card>
          <Card>
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h2 className="font-semibold">Wards in {lga.displayName}</h2>
              <span className="text-xs text-muted-foreground">{wards.length} wards</span>
            </div>
            <ul className="divide-y divide-border">
              {wards.map((w) => {
                const n = wardCounts.get(w.name);
                return (
                  <li key={w.code} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-xs text-muted-foreground">{w.code}</span>
                      <span>{titleCase(w.name)}</span>
                    </span>
                    {n !== undefined && <span className="font-mono font-semibold tabular">{formatNumber(n)}</span>}
                  </li>
                );
              })}
            </ul>
          </Card>
        </Container>
        <Container className="mt-8">
          <Link href="/lgas" className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline">
            <ArrowLeft className="size-4" /> All LGAs
          </Link>
        </Container>
      </section>
    </>
  );
}

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="font-display text-4xl font-semibold tabular">{value}</p>
      <p className="mt-1 text-sm text-white/60">{label}</p>
    </div>
  );
}
