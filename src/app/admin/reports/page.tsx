import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheet, FileText, Printer, Users, ShieldCheck, Download } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { PageHeader } from "@/components/admin/page-header";
import { Card, Alert } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { REPORTS } from "@/lib/analytics/reports";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  const user = await requireUser("reports.generate");
  const snap = await getStats();
  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Reporting"
        title="Reports"
        description={`Aggregate reports generated from the analytics snapshot of ${formatDateTime(snap.computedAt)}. They contain no personal data and are safe to circulate internally.`}
        actions={
          <Button asChild>
            <Link href="/admin/reports/summary">
              <Printer /> Printable summary
            </Link>
          </Button>
        }
      />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Object.entries(REPORTS).map(([key, r]) => (
          <Card key={key} className="flex flex-col p-6">
            <span className="w-fit rounded-lg bg-primary-soft p-2.5 text-primary">
              <FileText className="size-5" />
            </span>
            <h3 className="mt-4 font-semibold">{r.title}</h3>
            <p className="mt-1 flex-1 text-sm text-muted-foreground">{r.description}</p>
            <div className="mt-5 flex gap-2">
              <Button asChild size="sm">
                <a href={`/api/admin/reports/${key}?format=xlsx`}>
                  <FileSpreadsheet /> Excel
                </a>
              </Button>
              <Button asChild size="sm" variant="secondary">
                <a href={`/api/admin/reports/${key}?format=csv`}>
                  <Download /> CSV
                </a>
              </Button>
            </div>
          </Card>
        ))}
        <Card className="flex flex-col border-dashed p-6">
          <span className="w-fit rounded-lg bg-warning-soft p-2.5 text-warning">
            <Users className="size-5" />
          </span>
          <h3 className="mt-4 font-semibold">Member list export</h3>
          <p className="mt-1 flex-1 text-sm text-muted-foreground">
            Lists of individual members are exported from the Membership Directory using its filters. Exports are permission-controlled, size-limited and audited.
          </p>
          <div className="mt-5">
            {user.permissions.includes("members.export") ? (
              <Button asChild size="sm" variant="secondary">
                <Link href="/admin/members">Open directory</Link>
              </Button>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="size-3.5" /> Your role cannot export member lists.
              </p>
            )}
          </div>
        </Card>
      </div>
      <Alert variant="neutral" className="mt-6">
        <ShieldCheck />
        <span>Every report download is recorded in the audit log with your name and the time of generation.</span>
      </Alert>
    </div>
  );
}
