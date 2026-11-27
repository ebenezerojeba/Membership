import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Users, MapPinned, CheckCircle2, AlertTriangle } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { connectDB } from "@/lib/db/connect";
import { GeographicReference } from "@/lib/models";
import { PageHeader, StatCard } from "@/components/admin/page-header";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge } from "@/components/ui/primitives";
import { HBar } from "@/components/charts/charts";
import { LagosMap } from "@/components/charts/lagos-map";
import { LGAS, WARDS_BY_LGA, lgaBySlug, titleCase } from "@/lib/geo/reference";
import { formatNumber, formatPercent } from "@/lib/utils";

export const metadata: Metadata = { title: "LGA explorer" };

export default async function LgaExplorerPage({ params }: { params: Promise<{ slug: string }> }) {
  const user = await requireUser("analytics.read");
  const lga = lgaBySlug((await params).slug);
  if (!lga) notFound();
  await connectDB();
  const [snap, lcdas] = await Promise.all([getStats(), GeographicReference.find({ type: "lcda", parentLga: lga.name }).sort({ name: 1 }).lean()]);
  const stat = snap.data.byLga.find((l) => l.lga === lga.name);
  const wardStats = new Map(snap.data.byWard.filter((w) => w.lga === lga.name).map((w) => [w.ward, w]));
  const unknownWards = snap.data.byWard.filter((w) => w.lga === lga.name && !w.code);
  const wards = (WARDS_BY_LGA[lga.name] ?? []).map((w) => ({ ...w, count: wardStats.get(w.name)?.count ?? 0, complete: wardStats.get(w.name)?.complete ?? 0 }));
  const canMembers = user.permissions.includes("members.read");
  const count = stat?.count ?? 0;
  const maxWard = Math.max(1, ...wards.map((w) => w.count));

  return (
    <div className="animate-fade-up space-y-6">
      <Link href="/admin/geography" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Geographic Explorer
      </Link>
      <PageHeader eyebrow={`LGA ${lga.code}`} title={lga.displayName} description={`${wards.length} wards · ${lcdas.length} LCDA${lcdas.length === 1 ? "" : "s"} in the reference list`} className="mb-0" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Members" value={formatNumber(count)} icon={<Users />} sub={`${formatPercent(count, snap.data.totals.members)} of Lagos`} />
        <StatCard label="Wards with members" value={`${stat?.wards ?? 0} / ${wards.length}`} icon={<MapPinned />} />
        <StatCard label="Complete records" value={formatPercent(stat?.complete ?? 0, count)} icon={<CheckCircle2 />} tone="success" />
        <StatCard label="Needing review" value={formatNumber(stat?.withWarnings ?? 0)} icon={<AlertTriangle />} tone="warning" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_1.2fr]">
        <div className="space-y-6">
          <Card>
            <CardContent className="pt-5">
              <LagosMap
                values={Object.fromEntries(snap.data.byLga.map((l) => [l.lga, l.count]))}
                labels={Object.fromEntries(LGAS.map((l) => [l.name, l.displayName]))}
                hrefs={Object.fromEntries(LGAS.map((l) => [l.name, `/admin/geography/${l.slug}`]))}
                selected={lga.name}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Local Council Development Areas</CardTitle>
              <CardDescription>From the geographic reference list. Members are not assigned to LCDAs because the register has no LCDA field.</CardDescription>
            </CardHeader>
            <CardContent>
              {lcdas.length ? (
                <ul className="space-y-2">
                  {lcdas.map((c) => (
                    <li key={c._id.toString()} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm">
                      {c.name}
                      <Badge variant={c.verificationStatus === "verified" ? "success" : c.verificationStatus === "rejected" ? "danger" : "warning"}>{c.verificationStatus.replace("_", " ")}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No LCDAs listed for this LGA.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Ward distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <HBar data={[...wards].sort((a, b) => b.count - a.count).map((w) => ({ label: titleCase(w.name).slice(0, 22), value: w.count }))} />
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit overflow-hidden">
          <CardHeader>
            <CardTitle>Wards</CardTitle>
            <CardDescription>{canMembers ? "Select a ward to open its members in the directory." : "Ward-level membership totals."}</CardDescription>
          </CardHeader>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Ward</th>
                <th className="px-4 py-2.5 text-right">Members</th>
                <th className="hidden px-4 py-2.5 text-right sm:table-cell">Complete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {wards.map((w) => (
                <tr key={w.code} className="hover:bg-muted/40">
                  <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{w.code}</td>
                  <td className="px-4 py-2.5">
                    {canMembers ? (
                      <Link href={`/admin/members?lga=${encodeURIComponent(lga.name)}&ward=${encodeURIComponent(w.name)}`} className="font-medium hover:text-primary">
                        {titleCase(w.name)}
                      </Link>
                    ) : (
                      titleCase(w.name)
                    )}
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary/70" style={{ width: `${(w.count / maxWard) * 100}%` }} />
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(w.count)}</td>
                  <td className="hidden px-4 py-2.5 text-right tabular text-muted-foreground sm:table-cell">{formatPercent(w.complete, w.count)}</td>
                </tr>
              ))}
              {unknownWards.map((w) => (
                <tr key={w.ward} className="bg-warning-soft/50">
                  <td className="px-4 py-2.5 font-mono text-xs text-warning">??</td>
                  <td className="px-4 py-2.5 text-warning">{w.ward} (not in reference)</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(w.count)}</td>
                  <td className="hidden sm:table-cell" />
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
