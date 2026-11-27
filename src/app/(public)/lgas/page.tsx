import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Container, PageHero } from "@/components/public/sections";
import { Card } from "@/components/ui/primitives";
import { LagosMap } from "@/components/charts/lagos-map";
import { HBar } from "@/components/charts/charts";
import { getPublicStats } from "@/lib/services/public";
import { LGAS, WARDS_BY_LGA } from "@/lib/geo/reference";
import { formatNumber, formatPercent } from "@/lib/utils";

export const metadata: Metadata = { title: "Local Government Areas", description: "APC Lagos membership across the 20 Local Government Areas of Lagos State." };
export const dynamic = "force-dynamic";

export default async function LgasPage() {
  const stats = await getPublicStats();
  const byName = new Map(stats.byLga.map((l) => [l.lga, l]));
  const total = stats.total ?? stats.byLga.reduce((a, l) => a + (l.count ?? 0), 0);
  const showCounts = stats.byLga.some((l) => l.count !== null);
  const rows = LGAS.map((l) => ({ ref: l, stat: byName.get(l.name), wards: WARDS_BY_LGA[l.name]?.length ?? 0 })).sort((a, b) => (b.stat?.count ?? 0) - (a.stat?.count ?? 0) || a.ref.displayName.localeCompare(b.ref.displayName));
  return (
    <>
      <PageHero eyebrow="Geography" title="The 20 Local Government Areas" lead="Lagos State is divided into 20 constitutionally recognised Local Government Areas, organised into 245 wards. Membership totals are aggregates computed from the register." />
      <section className="py-16">
        <Container className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <Card className="p-4 sm:p-6">
            <LagosMap
              values={Object.fromEntries(stats.byLga.map((l) => [l.lga, l.count]))}
              labels={Object.fromEntries(LGAS.map((l) => [l.name, l.displayName]))}
              hrefs={Object.fromEntries(LGAS.map((l) => [l.name, `/lgas/${l.slug}`]))}
            />
          </Card>
          {showCounts && (
            <Card className="p-6">
              <h2 className="mb-4 font-semibold">Membership by LGA</h2>
              <HBar data={rows.map((r) => ({ label: r.ref.displayName, value: r.stat?.count ?? 0 }))} />
            </Card>
          )}
        </Container>
        <Container className="mt-10">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {rows.map(({ ref, stat, wards }) => (
              <Link key={ref.slug} href={`/lgas/${ref.slug}`} className="group rounded-2xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:shadow-raised">
                <div className="flex items-start justify-between">
                  <span className="font-mono text-xs text-muted-foreground">LGA {ref.code}</span>
                  <ArrowUpRight className="size-4 text-muted-foreground transition-colors group-hover:text-primary" />
                </div>
                <h3 className="mt-3 font-display text-xl font-semibold group-hover:text-primary">{ref.displayName}</h3>
                <div className="mt-4 flex items-end justify-between">
                  <div>
                    <p className="font-mono text-lg font-semibold tabular">{stat?.count != null ? formatNumber(stat.count) : "—"}</p>
                    <p className="text-xs text-muted-foreground">members{stat?.count != null && total ? ` · ${formatPercent(stat.count, total)}` : ""}</p>
                  </div>
                  <p className="text-right text-xs text-muted-foreground">
                    <span className="block font-mono text-sm font-semibold text-foreground">{wards}</span>wards
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </Container>
      </section>
    </>
  );
}
