import type { Metadata } from "next";
import Link from "next/link";
import { Users, CheckCircle2, AlertTriangle, CopyCheck, MapPinned, RefreshCw, ArrowRight, UploadCloud, Phone, Info } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { connectDB } from "@/lib/db/connect";
import { AuditLog, ImportHistory } from "@/lib/models";
import { PageHeader, StatCard, EmptyState } from "@/components/admin/page-header";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Alert } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { TrendArea, HBar, Donut } from "@/components/charts/charts";
import { ActionButton } from "@/components/admin/action-button";
import { refreshStatsAction } from "./actions";
import { LGAS } from "@/lib/geo/reference";
import { formatDateTime, formatNumber, formatPercent, relativeTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string; passwordChanged?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  await connectDB();
  const canAnalytics = user.permissions.includes("analytics.read");
  const [snap, imports, activity] = await Promise.all([
    canAnalytics ? getStats() : null,
    user.permissions.includes("imports.read") ? ImportHistory.find().sort({ finishedAt: -1 }).limit(4).lean() : [],
    user.permissions.includes("audit.read") ? AuditLog.find().sort({ at: -1 }).limit(7).lean() : [],
  ]);
  const firstName = user.name.split(" ")[0];
  const hour = Number(new Intl.DateTimeFormat("en-NG", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="animate-fade-up">
      {sp.denied && (
        <Alert variant="warning" className="mb-6">
          <AlertTriangle />
          <span>You do not have permission to open that page. Contact a Super Admin if you need access.</span>
        </Alert>
      )}
      {sp.passwordChanged && (
        <Alert variant="success" className="mb-6">
          <CheckCircle2 />
          <span>Your password has been updated and your other sessions were signed out.</span>
        </Alert>
      )}
      <PageHeader
        eyebrow="Dashboard overview"
        title={`${greeting}, ${firstName}`}
        description={snap ? <>Figures computed from the membership database · last refreshed {relativeTime(snap.computedAt)} ({formatDateTime(snap.computedAt)}).</> : "Welcome to the APC Lagos Membership Portal."}
        actions={
          canAnalytics && (
            <>
              <ActionButton variant="secondary" action={refreshStatsAction} pendingLabel="Refreshing…">
                <RefreshCw /> Refresh statistics
              </ActionButton>
              {user.permissions.includes("members.read") && (
                <Button asChild>
                  <Link href="/admin/members">
                    <Users /> Open directory
                  </Link>
                </Button>
              )}
            </>
          )
        }
      />

      {!snap ? (
        <Card className="p-6">
          <p className="text-sm text-muted-foreground">Your role gives access to the membership directory. Use the navigation to get started.</p>
        </Card>
      ) : snap.data.totals.members === 0 ? (
        <EmptyState
          icon={<UploadCloud />}
          title="No membership records yet"
          body="Import the membership register to populate the directory and analytics. The initial 900,000-row register should be loaded with the server-side import script (see docs/IMPORT.md)."
          action={
            user.permissions.includes("imports.create") && (
              <Button asChild>
                <Link href="/admin/imports/new">Start an import</Link>
              </Button>
            )
          }
        />
      ) : (
        <Dashboard snap={snap} canMembers={user.permissions.includes("members.read")} canQuality={user.permissions.includes("quality.read")} />
      )}

      {(imports.length > 0 || activity.length > 0) && (
        <div className="mt-6 grid gap-6 xl:grid-cols-2">
          {imports.length > 0 && (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent imports</CardTitle>
                  <CardDescription>Latest completed and failed import jobs</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/imports">
                    History <ArrowRight />
                  </Link>
                </Button>
              </CardHeader>
              <ul className="divide-y divide-border border-t border-border">
                {imports.map((i) => (
                  <li key={i._id.toString()} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <Link href={`/admin/imports/${i.jobId}`} className="block truncate font-medium hover:text-primary">
                        {i.fileName}
                      </Link>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(i.finishedAt)} · {i.actorName ?? "—"}
                      </span>
                    </div>
                    <div className="text-right">
                      <Badge variant={i.status === "completed" ? "success" : i.status === "failed" ? "danger" : "neutral"}>{i.status}</Badge>
                      <p className="mt-1 font-mono text-xs text-muted-foreground">{formatNumber((i.result as { inserted?: number })?.inserted ?? 0)} inserted</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {activity.length > 0 && (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent activity</CardTitle>
                  <CardDescription>From the administrative audit log</CardDescription>
                </div>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/audit">
                    Audit log <ArrowRight />
                  </Link>
                </Button>
              </CardHeader>
              <ul className="divide-y divide-border border-t border-border">
                {activity.map((a) => (
                  <li key={a._id.toString()} className="flex items-start justify-between gap-4 px-5 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate">
                        <span className="font-mono text-xs text-primary">{a.action}</span> <span className="text-muted-foreground">·</span> {a.summary}
                      </p>
                      <span className="text-xs text-muted-foreground">{a.actorEmail ?? "system"}</span>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(a.at)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function Dashboard({ snap, canMembers, canQuality }: { snap: NonNullable<Awaited<ReturnType<typeof getStats>>>; canMembers: boolean; canQuality: boolean }) {
  const d = snap.data;
  const t = d.totals;
  const clean = t.members - t.withWarnings;
  const otherWarnings = Math.max(0, t.withWarnings - t.incomplete);
  const lgaLabel = new Map(LGAS.map((l) => [l.name, l.displayName]));
  const lgaSlug = new Map(LGAS.map((l) => [l.name, l.slug]));
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total membership records" value={formatNumber(t.members)} icon={<Users />} sub={`${formatNumber(d.geography.lgasWithMembers)} LGAs · ${formatNumber(d.geography.wardsWithMembers)} wards`} />
        <StatCard label="Complete records" value={formatPercent(t.complete, t.members)} icon={<CheckCircle2 />} tone="success" sub={`${formatNumber(t.complete)} have every required field`} />
        <StatCard label="Incomplete records" value={formatNumber(t.incomplete)} icon={<Phone />} tone="warning" sub="Missing or unusable required field (mostly phone)" />
        <StatCard label="Possible duplicates" value={formatNumber(d.duplicates.personRows)} icon={<CopyCheck />} tone="danger" sub={`${formatNumber(d.duplicates.sharedPhoneRows)} records share a phone number`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Registration trend</CardTitle>
            <CardDescription>
              Members by registration month · {d.byMonth.filter((m) => m.count > 0).length} months with registrations
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TrendArea data={d.byMonth} xKey="month" yKey="count" labelFormat="month" height={280} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Record quality</CardTitle>
            <CardDescription>Share of records needing attention</CardDescription>
          </CardHeader>
          <CardContent>
            <Donut
              data={[
                { name: "No issues", value: clean },
                { name: "Incomplete", value: t.incomplete },
                { name: "Other warnings", value: otherWarnings },
              ]}
              centerValue={formatPercent(clean, t.members, 0)}
              centerLabel="Clean"
            />
            <ul className="mt-4 space-y-2 text-sm">
              {[
                ["No issues", clean, "bg-chart-1"],
                ["Incomplete", t.incomplete, "bg-chart-2"],
                ["Other warnings", otherWarnings, "bg-chart-3"],
              ].map(([l, v, c]) => (
                <li key={l as string} className="flex items-center gap-2">
                  <span className={`size-2.5 rounded-sm ${c}`} />
                  <span className="text-muted-foreground">{l}</span>
                  <span className="ml-auto font-mono font-semibold tabular">{formatNumber(v as number)}</span>
                </li>
              ))}
            </ul>
            {canQuality && (
              <Button asChild variant="link" className="mt-3">
                <Link href="/admin/quality">Review data quality →</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.15fr]">
        <Card>
          <CardHeader>
            <CardTitle>Membership by LGA</CardTitle>
            <CardDescription>All 20 Local Government Areas</CardDescription>
          </CardHeader>
          <CardContent>
            <HBar data={d.byLga.filter((l) => l.code).map((l) => ({ label: lgaLabel.get(l.lga) ?? l.lga, value: l.count }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Largest wards</CardTitle>
              <CardDescription>Top 12 of {d.geography.wardsWithMembers} wards by membership</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/admin/geography">
                <MapPinned /> Explorer
              </Link>
            </Button>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-border bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-5 py-2 font-semibold">Ward</th>
                  <th className="px-3 py-2 font-semibold">LGA</th>
                  <th className="px-5 py-2 text-right font-semibold">Members</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {d.byWard.slice(0, 12).map((w) => (
                  <tr key={`${w.lga}-${w.ward}`} className="hover:bg-muted/40">
                    <td className="px-5 py-2.5">
                      {canMembers ? (
                        <Link className="font-medium hover:text-primary" href={`/admin/members?lga=${encodeURIComponent(w.lga)}&ward=${encodeURIComponent(w.ward)}`}>
                          {w.ward}
                        </Link>
                      ) : (
                        w.ward
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <Link className="hover:text-primary" href={`/admin/geography/${lgaSlug.get(w.lga) ?? ""}`}>
                        {lgaLabel.get(w.lga) ?? w.lga}
                      </Link>
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono tabular">{formatNumber(w.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Info className="size-3.5" /> Statistics are aggregates computed with MongoDB aggregation pipelines over every record ({(snap.durationMs / 1000).toFixed(1)} s to compute).
      </p>
    </>
  );
}
