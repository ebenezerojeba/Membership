import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { AuditLog } from "@/lib/models";
import { PageHeader } from "@/components/admin/page-header";
import { Card, Badge, Input, NativeSelect } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatNumber } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit Logs" };

const CATEGORIES = [
  ["", "All activity"],
  ["auth.", "Sign-in & sessions"],
  ["member.", "Member views, edits & exports"],
  ["import.", "Imports"],
  ["quality.", "Data quality"],
  ["user.", "User management"],
  ["report.", "Reports"],
  ["settings.", "Settings & content"],
  ["geo.", "Geographic reference"],
  ["access.", "Access denied"],
] as const;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export default async function AuditPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("audit.read");
  const sp = await searchParams;
  const page = Math.max(1, Math.min(2000, Number(sp.page) || 1));
  const size = 50;
  const filter: Record<string, unknown> = {};
  if (sp.category && CATEGORIES.some(([k]) => k === sp.category)) filter.action = { $regex: `^${esc(sp.category)}` };
  if (sp.category === "settings.") filter.action = { $regex: "^(settings|content)\\." };
  if (sp.outcome && ["success", "failure", "denied"].includes(sp.outcome)) filter.outcome = sp.outcome;
  if (sp.actor) filter.actorEmail = { $regex: esc(sp.actor.toLowerCase().slice(0, 100)) };
  if (sp.target) filter.targetId = sp.target.slice(0, 60);
  if (sp.from || sp.to) {
    const r: Record<string, Date> = {};
    if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) r.$gte = new Date(`${sp.from}T00:00:00+01:00`);
    if (sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) r.$lte = new Date(`${sp.to}T23:59:59+01:00`);
    if (Object.keys(r).length) filter.at = r;
  }
  await connectDB();
  const [rows, total] = await Promise.all([AuditLog.find(filter).sort({ at: -1 }).skip((page - 1) * size).limit(size).lean(), AuditLog.countDocuments(filter).maxTimeMS(5000)]);
  const qs = (p: number) => {
    const u = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && k !== "page") as [string, string][]);
    u.set("page", String(p));
    return `?${u}`;
  };
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Administration" title="Audit Logs" description="Sign-ins, individual record views, corrections, exports, imports and administrative changes. Searches and list browsing are not logged. Entries cannot be edited or deleted in the portal." />
      <Card className="mb-4 p-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <NativeSelect name="category" defaultValue={sp.category ?? ""} aria-label="Category">
            {CATEGORIES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect name="outcome" defaultValue={sp.outcome ?? ""} aria-label="Outcome">
            <option value="">Any outcome</option>
            <option value="success">Success</option>
            <option value="failure">Failure</option>
            <option value="denied">Denied</option>
          </NativeSelect>
          <Input name="actor" placeholder="User email contains…" defaultValue={sp.actor ?? ""} />
          <Input name="target" placeholder="Target ID (e.g. member ID)" defaultValue={sp.target ?? ""} />
          <div className="flex gap-2 lg:col-span-2">
            <Input type="date" name="from" defaultValue={sp.from ?? ""} aria-label="From" />
            <Input type="date" name="to" defaultValue={sp.to ?? ""} aria-label="To" />
            <Button type="submit" size="icon" className="h-10 w-12 shrink-0" aria-label="Apply filters">
              <Search />
            </Button>
          </div>
        </form>
      </Card>
      <p className="mb-2 px-1 text-sm text-muted-foreground">{formatNumber(total)} entries</p>
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="px-5 py-3">Time (WAT)</th>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-5 py-3">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r._id.toString()} className="align-top hover:bg-muted/40">
                  <td className="whitespace-nowrap px-5 py-2.5 text-xs text-muted-foreground">{formatDateTime(r.at)}</td>
                  <td className="px-4 py-2.5">
                    <p className="text-xs font-medium">{r.actorEmail ?? "system"}</p>
                    {r.actorRole && <p className="text-[11px] text-muted-foreground">{r.actorRole}</p>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <span className="font-mono text-xs text-primary">{r.action}</span>{" "}
                    {r.outcome !== "success" && <Badge variant={r.outcome === "denied" ? "warning" : "danger"}>{r.outcome}</Badge>}
                  </td>
                  <td className="max-w-md px-4 py-2.5">
                    <p className="text-[13px]">{r.summary}</p>
                    {r.targetId && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {r.targetType}:{" "}
                        {r.targetType === "Member" ? (
                          <Link href={`/admin/members/${r.targetId}`} className="font-mono hover:text-primary">
                            {r.targetId}
                          </Link>
                        ) : r.targetType === "ImportJob" ? (
                          <Link href={`/admin/imports/${r.targetId}`} className="font-mono hover:text-primary">
                            {r.targetId}
                          </Link>
                        ) : (
                          <span className="font-mono">{r.targetId}</span>
                        )}
                      </p>
                    )}
                    {r.metadata && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground">Details</summary>
                        <pre className="mt-1 max-h-48 overflow-auto rounded bg-muted p-2 text-[11px]">{JSON.stringify(r.metadata, null, 2)}</pre>
                      </details>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-muted-foreground">{r.ip || "—"}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-muted-foreground">
                    No entries match these filters.
                  </td>
                </tr>
              )}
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
                  <Link href={qs(page - 1)}>Previous</Link>
                </Button>
              )}
              {page * size < total && (
                <Button asChild size="sm" variant="secondary">
                  <Link href={qs(page + 1)}>Next</Link>
                </Button>
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
