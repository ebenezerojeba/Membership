import type { Metadata } from "next";
import { Users, ShieldCheck, AlertTriangle, CopyCheck, Gauge, RefreshCw, Timer } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { connectDB } from "@/lib/db/connect";
import { ImportHistory } from "@/lib/models";
import { PageHeader, StatCard } from "@/components/admin/page-header";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Progress } from "@/components/ui/primitives";
import { TrendArea, CumulativeLine, HBar, Donut } from "@/components/charts/charts";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/overlays";
import { ActionButton } from "@/components/admin/action-button";
import { refreshStatsAction } from "../actions";
import { LGAS, titleCase } from "@/lib/geo/reference";
import { QUALITY_FLAGS, QUALITY_FLAG_LABELS, type QualityFlag } from "@/lib/import/normalize";
import { formatDateTime, formatNumber, formatPercent } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  await requireUser("analytics.read");
  await connectDB();
  const [snap, history] = await Promise.all([getStats(), ImportHistory.find().sort({ finishedAt: -1 }).limit(10).lean()]);
  const d = snap.data;
  const t = d.totals;
  const lgaLabel = new Map(LGAS.map((l) => [l.name, l.displayName]));
  const lgaSorted = d.byLga.filter((l) => l.code);
  const top = lgaSorted.slice(0, 7);
  const pie = [...top.map((l) => ({ name: lgaLabel.get(l.lga) ?? l.lga, value: l.count })), { name: "Other 13 LGAs", value: lgaSorted.slice(7).reduce((a, l) => a + l.count, 0) }];
  const wardsSorted = d.byWard.filter((w) => w.code);
  const smallest = [...wardsSorted].sort((a, b) => a.count - b.count).slice(0, 10);
  const flagRows = (Object.entries(d.flags) as [QualityFlag, number][]).filter(([f]) => QUALITY_FLAGS[f] !== undefined).sort((a, b) => b[1] - a[1]);
  const avgCompleteness = d.completeness.length ? d.completeness.reduce((a, c) => a + c.percent, 0) / d.completeness.length : 0;
  const busiestDays = [...d.byDay].sort((a, b) => b.count - a.count).slice(0, 5);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Intelligence"
        title="Analytics"
        description={`Computed from ${formatNumber(t.members)} membership records with MongoDB aggregation pipelines · snapshot ${formatDateTime(snap.computedAt)}.`}
        actions={
          <ActionButton variant="secondary" action={refreshStatsAction} pendingLabel="Recomputing…">
            <RefreshCw /> Recompute
          </ActionButton>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total records" value={formatNumber(t.members)} icon={<Users />} />
        <StatCard label="Valid records" value={formatNumber(t.valid)} icon={<ShieldCheck />} tone="success" sub={`${formatPercent(t.valid, t.members)} without open warnings`} />
        <StatCard label="Incomplete records" value={formatNumber(t.incomplete)} icon={<AlertTriangle />} tone="warning" sub={formatPercent(t.incomplete, t.members, 2)} />
        <StatCard label="Duplicate candidates" value={formatNumber(d.duplicates.personRows + d.duplicates.sharedPhoneRows)} icon={<CopyCheck />} tone="danger" sub={`${d.duplicates.personGroups} same-person · ${d.duplicates.sharedPhoneGroups} shared-phone groups`} />
        <StatCard label="Field completeness" value={`${avgCompleteness.toFixed(1)}%`} icon={<Gauge />} sub="Average across 8 fields" />
      </div>

      <Tabs defaultValue="membership" className="mt-8">
        <TabsList className="flex-wrap">
          <TabsTrigger value="membership">Membership</TabsTrigger>
          <TabsTrigger value="geography">Distribution</TabsTrigger>
          <TabsTrigger value="quality">Data quality</TabsTrigger>
          <TabsTrigger value="imports">Import performance</TabsTrigger>
        </TabsList>

        <TabsContent value="membership" className="mt-6 space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Registrations per month</CardTitle>
                <CardDescription>
                  {d.dateRange.min ? `${formatDateTime(d.dateRange.min).split(",")[0]} – ${formatDateTime(d.dateRange.max).split(",")[0]}` : "No dated records"}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <TrendArea data={d.byMonth} xKey="month" yKey="count" labelFormat="month" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Cumulative membership</CardTitle>
                <CardDescription>Running total by registration month</CardDescription>
              </CardHeader>
              <CardContent>
                <CumulativeLine data={d.byMonth} />
              </CardContent>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Daily registrations</CardTitle>
              <CardDescription>
                {d.byDay.length} days with registrations. Busiest:{" "}
                {busiestDays.map((b) => `${b.day} (${formatNumber(b.count)})`).join(", ")}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TrendArea data={d.byDay} xKey="day" yKey="count" labelFormat="day" height={240} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="geography" className="mt-6 space-y-6">
          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>Membership by LGA</CardTitle>
              </CardHeader>
              <CardContent>
                <HBar data={lgaSorted.map((l) => ({ label: lgaLabel.get(l.lga) ?? l.lga, value: l.count }))} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Share of membership</CardTitle>
                <CardDescription>Seven largest LGAs and the rest</CardDescription>
              </CardHeader>
              <CardContent>
                <Donut data={pie} height={260} centerValue={formatNumber(t.members)} centerLabel="members" />
                <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  {pie.map((p, i) => (
                    <li key={p.name} className="flex items-center gap-2">
                      <span className="size-2 rounded-sm" style={{ background: `var(--chart-${(i % 6) + 1})` }} />
                      <span className="truncate text-muted-foreground">{p.name}</span>
                      <span className="ml-auto font-mono tabular">{formatPercent(p.value, t.members)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </div>
          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Card>
              <CardHeader>
                <CardTitle>20 largest wards</CardTitle>
                <CardDescription>Out of {wardsSorted.length} wards with members</CardDescription>
              </CardHeader>
              <CardContent>
                <HBar data={wardsSorted.slice(0, 20).map((w) => ({ label: `${titleCase(w.ward).slice(0, 18)} (${lgaLabel.get(w.lga)?.slice(0, 8)})`, value: w.count }))} color="var(--chart-2)" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Smallest wards</CardTitle>
                <CardDescription>Candidates for mobilisation or data review</CardDescription>
              </CardHeader>
              <ul className="divide-y divide-border border-t border-border">
                {smallest.map((w) => (
                  <li key={w.lga + w.ward} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                    <span>
                      {titleCase(w.ward)} <span className="text-xs text-muted-foreground">· {lgaLabel.get(w.lga)}</span>
                    </span>
                    <span className="font-mono tabular">{formatNumber(w.count)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="quality" className="mt-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Field completeness</CardTitle>
                <CardDescription>Share of records with a present, usable value</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {d.completeness.map((c) => (
                  <div key={c.field}>
                    <div className="mb-1.5 flex justify-between text-sm">
                      <span>{c.field}</span>
                      <span className="font-mono tabular text-muted-foreground">
                        {formatNumber(c.present)} · <strong className="text-foreground">{c.percent.toFixed(2)}%</strong>
                      </span>
                    </div>
                    <Progress value={c.percent} tone={c.percent < 95 ? "warning" : "primary"} />
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">Middle names are optional; their absence does not make a record incomplete.</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Quality flags</CardTitle>
                <CardDescription>Records carrying each flag (a record can carry several)</CardDescription>
              </CardHeader>
              <ul className="divide-y divide-border border-t border-border">
                {flagRows.map(([f, n]) => (
                  <li key={f} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                    <span className="flex items-center gap-2">
                      <span className={`size-2 rounded-full ${QUALITY_FLAGS[f] === "warning" ? "bg-warning" : "bg-info"}`} />
                      {QUALITY_FLAG_LABELS[f]}
                    </span>
                    <span className="font-mono tabular">{formatNumber(n)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="imports" className="mt-6">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Timer className="size-4 text-muted-foreground" /> Import performance
              </CardTitle>
              <CardDescription>
                {d.imports.count} completed import{d.imports.count === 1 ? "" : "s"}
                {d.imports.avgRowsPerSecond ? ` · average ${formatNumber(d.imports.avgRowsPerSecond)} rows/second end-to-end` : ""}
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-2.5">File</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Rows</th>
                    <th className="px-4 py-2.5 text-right">Inserted</th>
                    <th className="px-4 py-2.5 text-right">Quarantined</th>
                    <th className="px-4 py-2.5 text-right">Duration</th>
                    <th className="px-5 py-2.5 text-right">Rows/s</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.map((h) => {
                    const s = (h.summary ?? {}) as { totalRows?: number; quarantinedRows?: number };
                    const r = (h.result ?? {}) as { inserted?: number };
                    return (
                      <tr key={h._id.toString()}>
                        <td className="px-5 py-2.5 font-medium">{h.fileName}</td>
                        <td className="px-4 py-2.5 capitalize">{h.status}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(s.totalRows ?? 0)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(r.inserted ?? 0)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(s.quarantinedRows ?? 0)}</td>
                        <td className="px-4 py-2.5 text-right tabular">{h.durationMs ? `${Math.round(h.durationMs / 1000)} s` : "—"}</td>
                        <td className="px-5 py-2.5 text-right font-mono tabular">{h.rowsPerSecond ? formatNumber(h.rowsPerSecond) : "—"}</td>
                      </tr>
                    );
                  })}
                  {!history.length && (
                    <tr>
                      <td colSpan={7} className="px-5 py-10 text-center text-muted-foreground">
                        No imports recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
