import { NextResponse } from "next/server";
import { apiUser, isResponse } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { audit } from "@/lib/services/audit";
import { REPORTS, buildReport, toCsv, toXlsx, type ReportKey } from "@/lib/analytics/reports";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ report: string }> }) {
  const user = await apiUser(req, "reports.generate", { limit: { limit: 60, window: 3600 }, bucket: "reports" });
  if (isResponse(user)) return user;
  const { report } = await params;
  if (!(report in REPORTS)) return NextResponse.json({ error: "Unknown report" }, { status: 404 });
  const key = report as ReportKey;
  const format = new URL(req.url).searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const snap = await getStats();
  const tables = await buildReport(key, snap.data, snap.computedAt);
  await audit(user, { action: "report.generate", targetType: "Report", targetId: key, summary: `Generated ${REPORTS[key].title} (${format.toUpperCase()})` });
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === "xlsx") {
    const buf = await toXlsx(REPORTS[key].title, tables, snap.computedAt);
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="apc-lagos-${key}-${stamp}.xlsx"`,
        "Cache-Control": "private, no-store",
      },
    });
  }
  return new Response(toCsv(tables), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="apc-lagos-${key}-${stamp}.csv"`, "Cache-Control": "private, no-store" },
  });
}
