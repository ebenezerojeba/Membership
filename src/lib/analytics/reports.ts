import "server-only";
import ExcelJS from "exceljs";
import { ImportHistory } from "@/lib/models";
import { LGAS, WARDS_BY_LGA } from "@/lib/geo/reference";
import { QUALITY_FLAGS, QUALITY_FLAG_LABELS, type QualityFlag } from "@/lib/import/normalize";
import type { Stats } from "./compute";

/** Aggregate reports only — none of these contain personal data. */
export const REPORTS = {
  "lga-summary": { title: "LGA membership summary", description: "Members, completeness and review counts for each of the 20 LGAs." },
  "ward-summary": { title: "Ward membership summary", description: "Member counts for all 245 wards, grouped by LGA." },
  "registration-trend": { title: "Registration trend", description: "Registrations per month and per day, with running totals." },
  "data-quality": { title: "Data-quality report", description: "Field completeness, quality-flag counts and duplicate candidates." },
  "import-history": { title: "Import history", description: "Every import with row counts, outcomes and throughput." },
} as const;
export type ReportKey = keyof typeof REPORTS;

type Table = { name: string; columns: string[]; rows: (string | number | null)[][] };

export async function buildReport(key: ReportKey, stats: Stats, computedAt: string): Promise<Table[]> {
  const lgaName = new Map(LGAS.map((l) => [l.name, l]));
  const total = stats.totals.members;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 10000) / 100 : 0);
  switch (key) {
    case "lga-summary":
      return [
        {
          name: "LGA summary",
          columns: ["LGA code", "LGA", "Members", "Share of Lagos (%)", "Wards with members", "Wards in reference", "Complete records", "Complete (%)", "Needing review", "First registration", "Last registration"],
          rows: stats.byLga.map((l) => [l.code, lgaName.get(l.lga)?.displayName ?? l.lga, l.count, pct(l.count, total), l.wards, WARDS_BY_LGA[l.lga]?.length ?? null, l.complete, pct(l.complete, l.count), l.withWarnings, l.firstReg?.slice(0, 10) ?? null, l.lastReg?.slice(0, 10) ?? null]),
        },
      ];
    case "ward-summary": {
      const rows = [...stats.byWard].sort((a, b) => a.lga.localeCompare(b.lga) || (a.code ?? "").localeCompare(b.code ?? ""));
      return [
        {
          name: "Ward summary",
          columns: ["LGA code", "LGA", "Ward code", "Ward", "Members", "Complete records", "Complete (%)", "Share of LGA (%)"],
          rows: rows.map((w) => {
            const lga = stats.byLga.find((l) => l.lga === w.lga);
            return [lgaName.get(w.lga)?.code ?? null, lgaName.get(w.lga)?.displayName ?? w.lga, w.code, w.ward, w.count, w.complete, pct(w.complete, w.count), pct(w.count, lga?.count ?? 0)];
          }),
        },
      ];
    }
    case "registration-trend": {
      let run = 0;
      let runD = 0;
      return [
        { name: "Monthly", columns: ["Month", "Registrations", "Cumulative"], rows: stats.byMonth.map((m) => [m.month, m.count, (run += m.count)]) },
        { name: "Daily", columns: ["Date", "Registrations", "Cumulative"], rows: stats.byDay.map((d) => [d.day, d.count, (runD += d.count)]) },
      ];
    }
    case "data-quality":
      return [
        {
          name: "Overview",
          columns: ["Measure", "Value"],
          rows: [
            ["Snapshot computed at", computedAt],
            ["Total records", total],
            ["Complete records", stats.totals.complete],
            ["Incomplete records", stats.totals.incomplete],
            ["Records with open warnings", stats.totals.withWarnings],
            ["Records corrected by administrators", stats.totals.corrected],
            ["Possible duplicate persons (groups)", stats.duplicates.personGroups],
            ["Possible duplicate persons (records)", stats.duplicates.personRows],
            ["Shared phone numbers (groups)", stats.duplicates.sharedPhoneGroups],
            ["Shared phone numbers (records)", stats.duplicates.sharedPhoneRows],
          ],
        },
        { name: "Completeness", columns: ["Field", "Records with value", "Completeness (%)"], rows: stats.completeness.map((c) => [c.field, c.present, c.percent]) },
        {
          name: "Quality flags",
          columns: ["Flag", "Description", "Severity", "Records"],
          rows: (Object.entries(stats.flags) as [QualityFlag, number][]).sort((a, b) => b[1] - a[1]).map(([f, n]) => [f, QUALITY_FLAG_LABELS[f] ?? f, QUALITY_FLAGS[f] ?? "", n]),
        },
      ];
    case "import-history": {
      const hist = await ImportHistory.find().sort({ finishedAt: -1 }).limit(500).lean();
      return [
        {
          name: "Imports",
          columns: ["Finished", "File", "Origin", "Policy", "Status", "Actor", "Total rows", "Valid rows", "Quarantined", "Inserted", "Updated", "Skipped (existing)", "Duration (s)", "Rows/s", "Error"],
          rows: hist.map((h) => {
            const s = (h.summary ?? {}) as Record<string, number>;
            const r = (h.result ?? {}) as Record<string, number>;
            return [h.finishedAt?.toISOString() ?? null, h.fileName ?? null, h.origin ?? null, h.policy ?? null, h.status, h.actorName ?? null, s.totalRows ?? 0, s.validRows ?? 0, s.quarantinedRows ?? 0, r.inserted ?? 0, r.updated ?? 0, r.skippedExisting ?? 0, h.durationMs ? Math.round(h.durationMs / 1000) : null, h.rowsPerSecond ?? null, h.error ?? null];
          }),
        },
      ];
    }
  }
}

const csvCell = (v: string | number | null) => {
  if (v === null || v === undefined) return "";
  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v === "string" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function toCsv(tables: Table[]): string {
  return (
    "﻿" +
    tables
      .map((t) => (tables.length > 1 ? `# ${t.name}\n` : "") + [t.columns.map(csvCell).join(","), ...t.rows.map((r) => r.map(csvCell).join(","))].join("\n"))
      .join("\n\n")
  );
}

export async function toXlsx(title: string, tables: Table[], computedAt: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "APC Lagos Membership Portal";
  wb.created = new Date();
  for (const t of tables) {
    const ws = wb.addWorksheet(t.name.slice(0, 31));
    ws.addRow([title]).font = { bold: true, size: 14 };
    ws.addRow([`Computed from the membership database · snapshot ${computedAt}`]).font = { italic: true, color: { argb: "FF5D646B" } };
    ws.addRow([]);
    const header = ws.addRow(t.columns);
    header.font = { bold: true, color: { argb: "FFFFFFFF" } };
    header.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6B3F" } }));
    for (const r of t.rows) ws.addRow(r);
    ws.columns.forEach((col, i) => (col.width = Math.min(48, Math.max(12, t.columns[i]?.length + 4 || 12))));
    ws.views = [{ state: "frozen", ySplit: 4 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
