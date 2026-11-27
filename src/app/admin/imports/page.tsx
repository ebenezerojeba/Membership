import type { Metadata } from "next";
import Link from "next/link";
import { UploadCloud, History } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { ImportJob } from "@/lib/models";
import { PageHeader, EmptyState } from "@/components/admin/page-header";
import { Card, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { formatBytes, formatDateTime, formatNumber } from "@/lib/utils";

export const metadata: Metadata = { title: "Import History" };

const STATUS_VARIANT: Record<string, "success" | "danger" | "neutral" | "warning" | "info"> = { completed: "success", failed: "danger", cancelled: "neutral", analyzed: "info" };

export default async function ImportsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await requireUser("imports.read");
  await connectDB();
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const size = 25;
  const [jobs, total] = await Promise.all([
    ImportJob.find({}, { fileName: 1, fileSize: 1, fileType: 1, origin: 1, status: 1, policy: 1, summary: 1, result: 1, createdByName: 1, createdAt: 1, completedAt: 1, progress: 1 })
      .sort({ createdAt: -1 })
      .skip((page - 1) * size)
      .limit(size)
      .lean(),
    ImportJob.countDocuments(),
  ]);
  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Data"
        title="Import History"
        description="Every import job, its validation summary and outcome. Interrupted jobs can be resumed from their last checkpoint."
        actions={
          user.permissions.includes("imports.create") && (
            <Button asChild>
              <Link href="/admin/imports/new">
                <UploadCloud /> New import
              </Link>
            </Button>
          )
        }
      />
      {!jobs.length ? (
        <EmptyState icon={<History />} title="No imports yet" body="Imports from the web portal and from the server-side script appear here." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="px-5 py-3">File</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Rows</th>
                  <th className="px-4 py-3 text-right">Inserted</th>
                  <th className="px-4 py-3 text-right">Updated</th>
                  <th className="px-4 py-3 text-right">Quarantined</th>
                  <th className="px-4 py-3">Started</th>
                  <th className="px-5 py-3">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {jobs.map((j) => (
                  <tr key={j._id.toString()} className="hover:bg-muted/40">
                    <td className="px-5 py-3">
                      <Link href={`/admin/imports/${j._id}`} className="font-medium hover:text-primary">
                        {j.fileName}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {j.fileType.toUpperCase()} · {formatBytes(j.fileSize ?? 0)} · {j.origin === "cli" ? "server script" : "web upload"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[j.status] ?? "warning"}>{j.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular">{formatNumber(j.summary?.totalRows || j.progress?.rowsRead || 0)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular">{formatNumber(j.result?.inserted ?? 0)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular">{formatNumber(j.result?.updated ?? 0)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular">{formatNumber(j.summary?.quarantinedRows ?? 0)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(j.createdAt)}</td>
                    <td className="px-5 py-3 text-muted-foreground">{j.createdByName ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {total > size && (
            <div className="flex items-center justify-between border-t border-border px-5 py-3 text-sm">
              <span className="text-muted-foreground">
                Page {page} of {Math.ceil(total / size)}
              </span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`?page=${page - 1}`}>Previous</Link>
                  </Button>
                )}
                {page * size < total && (
                  <Button asChild size="sm" variant="secondary">
                    <Link href={`?page=${page + 1}`}>Next</Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
