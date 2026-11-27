"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpDown } from "lucide-react";
import { LagosMap } from "@/components/charts/lagos-map";
import { GroupedBar } from "@/components/charts/charts";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/primitives";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/overlays";
import { formatNumber, formatPercent, formatDate } from "@/lib/utils";

export type LgaRow = { lga: string; displayName: string; slug: string; code: string; count: number; complete: number; withWarnings: number; wards: number; referenceWards: number; lcdas: number; firstReg: string | null; lastReg: string | null };
type Metric = "count" | "completeness" | "warnings" | "perWard";

const METRICS: { key: Metric; label: string; value: (r: LgaRow) => number; fmt: (n: number) => string }[] = [
  { key: "count", label: "Members", value: (r) => r.count, fmt: formatNumber },
  { key: "completeness", label: "Completeness %", value: (r) => (r.count ? Math.round((r.complete / r.count) * 1000) / 10 : 0), fmt: (n) => `${n}%` },
  { key: "warnings", label: "Needing review", value: (r) => r.withWarnings, fmt: formatNumber },
  { key: "perWard", label: "Members per ward", value: (r) => (r.wards ? Math.round(r.count / r.wards) : 0), fmt: formatNumber },
];

export function GeographyExplorer({ rows, total }: { rows: LgaRow[]; total: number }) {
  const [metric, setMetric] = useState<Metric>("count");
  const [sortKey, setSortKey] = useState<keyof LgaRow | "share" | "completeness">("count");
  const [desc, setDesc] = useState(true);
  const [compare, setCompare] = useState<string[]>(() => rows.slice(0, 5).map((r) => r.lga));
  const m = METRICS.find((x) => x.key === metric)!;

  const sorted = useMemo(() => {
    const val = (r: LgaRow) => (sortKey === "share" ? r.count : sortKey === "completeness" ? r.complete / Math.max(r.count, 1) : (r[sortKey] as number | string));
    return [...rows].sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c = typeof x === "string" ? x.localeCompare(String(y)) : (x as number) - (y as number);
      return desc ? -c : c;
    });
  }, [rows, sortKey, desc]);

  const th = (key: typeof sortKey, label: string, right = true) => (
    <th className={`whitespace-nowrap px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground ${right ? "text-right" : "text-left"}`}>
      <button
        className="inline-flex items-center gap-1 hover:text-foreground"
        onClick={() => {
          if (sortKey === key) setDesc(!desc);
          else {
            setSortKey(key);
            setDesc(true);
          }
        }}
      >
        {label} <ArrowUpDown className="size-3 opacity-50" />
      </button>
    </th>
  );

  const compareRows = rows.filter((r) => compare.includes(r.lga));
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Lagos State map</CardTitle>
            <CardDescription>Click an LGA to explore its wards.</CardDescription>
          </div>
          <Tabs value={metric} onValueChange={(v) => setMetric(v as Metric)}>
            <TabsList>
              {METRICS.map((x) => (
                <TabsTrigger key={x.key} value={x.key}>
                  {x.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          <LagosMap
            values={Object.fromEntries(rows.map((r) => [r.lga, m.value(r)]))}
            labels={Object.fromEntries(rows.map((r) => [r.lga, r.displayName]))}
            hrefs={Object.fromEntries(rows.map((r) => [r.lga, `/admin/geography/${r.slug}`]))}
            metricLabel={m.label}
          />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader>
          <CardTitle>LGA comparison</CardTitle>
          <CardDescription>Tick LGAs to compare them in the chart below. Totals come from the latest analytics snapshot.</CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-border bg-muted/60">
                <th className="w-10 px-4 py-3" />
                {th("displayName", "LGA", false)}
                {th("count", "Members")}
                {th("share", "Share")}
                {th("wards", "Wards")}
                {th("completeness", "Complete")}
                {th("withWarnings", "Needs review")}
                {th("lcdas", "LCDAs")}
                <th className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Registered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sorted.map((r) => (
                <tr key={r.lga} className="hover:bg-muted/40">
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--primary)]"
                      checked={compare.includes(r.lga)}
                      onChange={(e) => setCompare((c) => (e.target.checked ? [...c, r.lga] : c.filter((x) => x !== r.lga)))}
                      aria-label={`Compare ${r.displayName}`}
                    />
                  </td>
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/geography/${r.slug}`} className="font-medium hover:text-primary">
                      {r.displayName}
                    </Link>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{r.code}</span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(r.count)}</td>
                  <td className="px-4 py-2.5 text-right tabular text-muted-foreground">{formatPercent(r.count, total)}</td>
                  <td className="px-4 py-2.5 text-right tabular">
                    {r.wards}
                    {r.wards !== r.referenceWards && <span className="text-warning"> / {r.referenceWards}</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular">{formatPercent(r.complete, r.count)}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular">{formatNumber(r.withWarnings)}</td>
                  <td className="px-4 py-2.5 text-right tabular">{r.lcdas || "—"}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs text-muted-foreground">
                    {formatDate(r.firstReg, { month: "short", year: "2-digit" })} – {formatDate(r.lastReg, { month: "short", year: "2-digit" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {compareRows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Comparison</CardTitle>
            <CardDescription>Members, complete records and records needing review for the selected LGAs.</CardDescription>
          </CardHeader>
          <CardContent>
            <GroupedBar
              data={compareRows.map((r) => ({ label: r.displayName, members: r.count, complete: r.complete, review: r.withWarnings }))}
              keys={[
                { key: "members", name: "Members" },
                { key: "complete", name: "Complete" },
                { key: "review", name: "Needs review" },
              ]}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
