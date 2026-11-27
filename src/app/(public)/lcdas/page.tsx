import type { Metadata } from "next";
import Link from "next/link";
import { Info, Network } from "lucide-react";
import { Container, PageHero, EmptyNotice } from "@/components/public/sections";
import { Alert } from "@/components/ui/primitives";
import { getPublicStats, getVerifiedLcdas } from "@/lib/services/public";
import { LGAS } from "@/lib/geo/reference";
import { formatNumber } from "@/lib/utils";

export const metadata: Metadata = { title: "LCDAs", description: "Local Council Development Areas of Lagos State and their parent LGAs." };
export const dynamic = "force-dynamic";

export default async function LcdasPage() {
  const [lcdas, stats] = await Promise.all([getVerifiedLcdas(), getPublicStats()]);
  const byParent = new Map<string, typeof lcdas>();
  for (const c of lcdas) byParent.set(c.parentLga, [...(byParent.get(c.parentLga) ?? []), c]);
  const lgaCount = new Map(stats.byLga.map((l) => [l.lga, l.count]));
  return (
    <>
      <PageHero
        eyebrow="Geography"
        title="Local Council Development Areas"
        lead="In addition to its 20 Local Government Areas, Lagos State administers Local Council Development Areas (LCDAs) created within them. Together they are often referred to as the state's 57 councils."
      />
      <section className="py-14">
        <Container>
          <Alert variant="info" className="mb-8">
            <Info />
            <div>
              The membership register records each member&apos;s LGA and ward, not their LCDA, so membership totals are shown for the parent LGA only. LCDAs are listed here once the secretariat has verified the reference list.
            </div>
          </Alert>
          {lcdas.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {LGAS.filter((l) => byParent.has(l.name)).map((l) => (
                <div key={l.slug} className="rounded-2xl border border-border bg-card p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Parent LGA</p>
                      <Link href={`/lgas/${l.slug}`} className="font-display text-xl font-semibold hover:text-primary">
                        {l.displayName}
                      </Link>
                    </div>
                    {lgaCount.get(l.name) != null && (
                      <div className="text-right">
                        <p className="font-mono text-sm font-semibold tabular">{formatNumber(lgaCount.get(l.name)!)}</p>
                        <p className="text-[11px] text-muted-foreground">LGA members</p>
                      </div>
                    )}
                  </div>
                  <ul className="mt-5 space-y-2">
                    {byParent.get(l.name)!.map((c) => (
                      <li key={c.slug} className="flex items-center gap-2.5 text-sm">
                        <span className="size-1.5 rounded-full bg-accent" />
                        {c.name} LCDA
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <EmptyNotice icon={<Network />} title="LCDA reference list awaiting verification" body="The list of LCDAs and their parent LGAs will be published here once it has been verified by the secretariat." />
          )}
        </Container>
      </section>
    </>
  );
}
