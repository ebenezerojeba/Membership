import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { audit } from "@/lib/services/audit";
import { Emblem } from "@/components/brand/logo";
import { PrintButton } from "./print-button";
import { LGAS } from "@/lib/geo/reference";
import { formatDate, formatDateTime, formatMonth, formatNumber, formatPercent } from "@/lib/utils";

export const metadata: Metadata = { title: "Membership summary report" };

export default async function SummaryReport() {
  const user = await requireUser("reports.generate");
  const snap = await getStats();
  await audit(user, { action: "report.view", targetType: "Report", targetId: "summary", summary: "Viewed printable membership summary" });
  const d = snap.data;
  const t = d.totals;
  const lga = new Map(LGAS.map((l) => [l.name, l]));
  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-6 flex items-center justify-between">
        <Link href="/admin/reports" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Reports
        </Link>
        <PrintButton />
      </div>
      <article className="rounded-xl border border-border bg-white p-10 shadow-card print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between border-b-2 border-primary pb-6">
          <div className="flex items-center gap-3">
            <Emblem className="size-12" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">All Progressives Congress · Lagos State</p>
              <h1 className="font-display text-3xl font-semibold">Membership Summary Report</h1>
            </div>
          </div>
          <div className="text-right text-xs text-muted-foreground">
            <p>Generated {formatDateTime(new Date())}</p>
            <p>Data snapshot {formatDateTime(snap.computedAt)}</p>
            <p>Prepared by {user.name}</p>
          </div>
        </header>

        <section className="mt-8 grid grid-cols-4 gap-4">
          {[
            ["Total members", formatNumber(t.members)],
            ["Complete records", formatPercent(t.complete, t.members)],
            ["LGAs / wards covered", `${d.geography.lgasWithMembers} / ${d.geography.wardsWithMembers}`],
            ["Registration period", d.dateRange.min ? `${formatDate(d.dateRange.min, { month: "short", year: "numeric" })} – ${formatDate(d.dateRange.max, { month: "short", year: "numeric" })}` : "—"],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg bg-muted/60 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{l}</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular">{v}</p>
            </div>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="font-display text-xl font-semibold">Membership by Local Government Area</h2>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="border-b border-foreground/20 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2">Code</th>
                <th className="py-2">LGA</th>
                <th className="py-2 text-right">Members</th>
                <th className="py-2 text-right">Share</th>
                <th className="py-2 text-right">Wards</th>
                <th className="py-2 text-right">Complete</th>
              </tr>
            </thead>
            <tbody>
              {d.byLga.map((l) => (
                <tr key={l.lga} className="border-b border-border">
                  <td className="py-1.5 font-mono text-xs">{l.code}</td>
                  <td className="py-1.5">{lga.get(l.lga)?.displayName ?? l.lga}</td>
                  <td className="py-1.5 text-right font-mono tabular">{formatNumber(l.count)}</td>
                  <td className="py-1.5 text-right tabular">{formatPercent(l.count, t.members)}</td>
                  <td className="py-1.5 text-right tabular">{l.wards}</td>
                  <td className="py-1.5 text-right tabular">{formatPercent(l.complete, l.count)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td />
                <td className="py-2">Lagos State</td>
                <td className="py-2 text-right font-mono tabular">{formatNumber(t.members)}</td>
                <td className="py-2 text-right">100%</td>
                <td className="py-2 text-right">{d.geography.wardsWithMembers}</td>
                <td className="py-2 text-right">{formatPercent(t.complete, t.members)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="mt-10 grid grid-cols-2 gap-10 break-inside-avoid">
          <div>
            <h2 className="font-display text-xl font-semibold">Registrations by month</h2>
            <table className="mt-3 w-full text-sm">
              <tbody>
                {d.byMonth.map((m) => (
                  <tr key={m.month} className="border-b border-border">
                    <td className="py-1.5">{formatMonth(m.month)}</td>
                    <td className="py-1.5 text-right font-mono tabular">{formatNumber(m.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h2 className="font-display text-xl font-semibold">Data quality</h2>
            <table className="mt-3 w-full text-sm">
              <tbody>
                {[
                  ["Incomplete records", t.incomplete],
                  ["Records needing review", t.withWarnings],
                  ["Corrected by administrators", t.corrected],
                  ["Possible duplicate persons", d.duplicates.personRows],
                  ["Records sharing a phone", d.duplicates.sharedPhoneRows],
                ].map(([l, v]) => (
                  <tr key={l as string} className="border-b border-border">
                    <td className="py-1.5">{l}</td>
                    <td className="py-1.5 text-right font-mono tabular">{formatNumber(v as number)}</td>
                  </tr>
                ))}
                {d.completeness.map((c) => (
                  <tr key={c.field} className="border-b border-border">
                    <td className="py-1.5 text-muted-foreground">{c.field} completeness</td>
                    <td className="py-1.5 text-right tabular">{c.percent.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <footer className="mt-12 border-t border-border pt-4 text-[11px] text-muted-foreground">
          Confidential — internal party document. Figures are aggregates computed from the APC Lagos membership register; no personal data is included.
        </footer>
      </article>
    </div>
  );
}
