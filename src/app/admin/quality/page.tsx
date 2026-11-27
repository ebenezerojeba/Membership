import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, AlertTriangle, CopyCheck, Phone, FileWarning, ScanSearch, ExternalLink, CheckCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getStats } from "@/lib/services/stats";
import { connectDB } from "@/lib/db/connect";
import { ImportRowError, Member } from "@/lib/models";
import { maskPhone } from "@/lib/services/audit";
import { PageHeader, StatCard } from "@/components/admin/page-header";
import { Card, CardHeader, CardTitle, CardDescription, Badge, CardContent } from "@/components/ui/primitives";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/overlays";
import { ActionButton } from "@/components/admin/action-button";
import { acknowledgeFlagEverywhereAction, scanDuplicatesAction, setQuarantineStatusAction } from "./actions";
import { QUALITY_FLAGS, QUALITY_FLAG_LABELS, type QualityFlag } from "@/lib/import/normalize";
import { titleCase } from "@/lib/geo/reference";
import { formatDate, formatNumber, formatPercent } from "@/lib/utils";

export const metadata: Metadata = { title: "Data Quality" };

type Group = { _id: string; n: number; members: { memberId: string; fullName: string; lga: string | null; ward: string | null; registrationDate: Date | null; phone: string | null }[] };

export default async function QualityPage() {
  const user = await requireUser("quality.read");
  await connectDB();
  const canResolve = user.permissions.includes("quality.resolve");
  const canPhone = user.permissions.includes("members.read_phone");
  const canMembers = user.permissions.includes("members.read");
  const groupPipeline = (field: "personKey" | "phone", limit: number) => [
    { $match: { "quality.flags": field === "phone" ? "shared_phone" : "possible_duplicate_person" } },
    { $group: { _id: `$${field}`, n: { $sum: 1 }, members: { $push: { memberId: "$memberId", fullName: "$fullName", lga: "$lga", ward: "$ward", registrationDate: "$registrationDate", phone: "$phone" } } } },
    { $match: { n: { $gt: 1 } } },
    { $sort: { n: -1 as const, _id: 1 as const } },
    { $limit: limit },
  ];
  const [snap, personGroups, phoneGroups, quarantine, quarantineOpen, ackCounts] = await Promise.all([
    getStats(),
    Member.aggregate<Group>(groupPipeline("personKey", 50)),
    Member.aggregate<Group>(groupPipeline("phone", 60)),
    ImportRowError.find({ status: "open" }).sort({ createdAt: -1 }).limit(50).lean(),
    ImportRowError.countDocuments({ status: "open" }),
    Member.aggregate<{ _id: string; n: number }>([{ $match: { "quality.acknowledged": { $exists: true } } }, { $unwind: "$quality.acknowledged" }, { $group: { _id: "$quality.acknowledged", n: { $sum: 1 } } }]),
  ]);
  const d = snap.data;
  const acked = new Map(ackCounts.map((a) => [a._id, a.n]));
  const flagRows = (Object.entries(d.flags) as [QualityFlag, number][]).filter(([f]) => QUALITY_FLAGS[f]).sort((a, b) => (QUALITY_FLAGS[a[0]] === QUALITY_FLAGS[b[0]] ? b[1] - a[1] : QUALITY_FLAGS[a[0]] === "warning" ? -1 : 1));
  const showPhone = (p: string | null) => (canPhone ? p : maskPhone(p));

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Data"
        title="Data Quality"
        description="Every record is checked with the same rules at import and after each correction. Issues are flagged for human review — records are never silently changed or removed."
        actions={
          canResolve && (
            <ActionButton variant="secondary" action={scanDuplicatesAction} pendingLabel="Scanning…">
              <ScanSearch /> Run duplicate scan
            </ActionButton>
          )
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Records needing review" value={formatNumber(d.totals.withWarnings)} icon={<AlertTriangle />} tone="warning" sub={formatPercent(d.totals.withWarnings, d.totals.members, 2)} />
        <StatCard label="Incomplete records" value={formatNumber(d.totals.incomplete)} icon={<Phone />} tone="warning" />
        <StatCard label="Possible duplicate persons" value={formatNumber(d.duplicates.personRows)} icon={<CopyCheck />} tone="danger" sub={`${d.duplicates.personGroups} groups · same name & phone`} />
        <StatCard label="Shared phone numbers" value={formatNumber(d.duplicates.sharedPhoneRows)} icon={<Phone />} sub={`${d.duplicates.sharedPhoneGroups} numbers`} />
        <StatCard label="Quarantined import rows" value={formatNumber(quarantineOpen)} icon={<FileWarning />} tone={quarantineOpen ? "danger" : "success"} sub="Open for review" />
      </div>

      <Tabs defaultValue="flags" className="mt-8">
        <TabsList className="flex-wrap">
          <TabsTrigger value="flags">Quality flags</TabsTrigger>
          <TabsTrigger value="duplicates">Duplicates ({personGroups.length})</TabsTrigger>
          <TabsTrigger value="phones">Shared phones ({d.duplicates.sharedPhoneGroups})</TabsTrigger>
          <TabsTrigger value="quarantine">Quarantine ({quarantineOpen})</TabsTrigger>
        </TabsList>

        <TabsContent value="flags" className="mt-6">
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <th className="px-5 py-3">Check</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3 text-right">Records</th>
                  <th className="px-4 py-3 text-right">Reviewed</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {flagRows.map(([f, n]) => {
                  const sev = QUALITY_FLAGS[f];
                  const reviewed = acked.get(f) ?? 0;
                  return (
                    <tr key={f} className="hover:bg-muted/40">
                      <td className="px-5 py-3">
                        <p className="font-medium">{QUALITY_FLAG_LABELS[f]}</p>
                        <p className="font-mono text-[11px] text-muted-foreground">{f}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={sev === "warning" ? "warning" : "info"}>{sev === "warning" ? "Needs review" : "Auto-normalised"}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular">{formatNumber(n)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular text-muted-foreground">{sev === "warning" ? formatNumber(reviewed) : "—"}</td>
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1">
                          {canMembers && (
                            <Link href={`/admin/members?flag=${f}`} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-primary hover:bg-primary-soft">
                              View <ExternalLink className="size-3" />
                            </Link>
                          )}
                          {canResolve && sev === "warning" && reviewed < n && (
                            <ActionButton size="sm" variant="ghost" className="h-7 text-xs" action={acknowledgeFlagEverywhereAction.bind(null, f)} confirm={`Mark “${QUALITY_FLAG_LABELS[f]}” as reviewed on all ${n} records? The records themselves are not changed.`}>
                              <CheckCheck /> Mark reviewed
                            </ActionButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Field completeness</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {d.completeness.map((c) => (
                <div key={c.field} className="flex items-center justify-between border-b border-border pb-2 text-sm">
                  <span>{c.field}</span>
                  <span className={`font-mono tabular ${c.percent < 95 ? "text-warning" : "text-primary"}`}>{c.percent.toFixed(2)}%</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="duplicates" className="mt-6">
          <GroupList title="Possible duplicate persons" description="Records with the same first name, last name and phone number under different member IDs. Review them and correct or archive as appropriate." groups={personGroups} showPhone={showPhone} canMembers={canMembers} />
        </TabsContent>
        <TabsContent value="phones" className="mt-6">
          <GroupList title="Shared phone numbers" description="Phone numbers recorded on more than one member (often family members). Showing up to 60 numbers." groups={phoneGroups} showPhone={showPhone} canMembers={canMembers} />
        </TabsContent>

        <TabsContent value="quarantine" className="mt-6">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle>Quarantined import rows</CardTitle>
              <CardDescription>Rows that could not be imported (missing or invalid member ID, or a duplicate ID within the same file). They are preserved exactly as received.</CardDescription>
            </CardHeader>
            {quarantine.length ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <th className="px-5 py-2.5">File · row</th>
                    <th className="px-4 py-2.5">Member ID</th>
                    <th className="px-4 py-2.5">Issue</th>
                    <th className="px-4 py-2.5">Raw name</th>
                    <th className="px-5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {quarantine.map((q) => {
                    const raw = (q.raw ?? {}) as Record<string, string | null>;
                    return (
                      <tr key={q._id.toString()}>
                        <td className="px-5 py-2.5">
                          <Link href={`/admin/imports/${q.jobId}`} className="hover:text-primary">
                            {q.fileName}
                          </Link>{" "}
                          · <span className="font-mono">{q.row}</span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs">{q.memberId ?? "—"}</td>
                        <td className="px-4 py-2.5">{(q.issues as string[]).map((i: string) => QUALITY_FLAG_LABELS[i as QualityFlag] ?? i).join(", ")}</td>
                        <td className="px-4 py-2.5">{canMembers ? [raw.first_name, raw.last_name].filter(Boolean).join(" ") || "—" : "Restricted"}</td>
                        <td className="px-5 py-2.5">
                          {canResolve && (
                            <div className="flex justify-end gap-1">
                              <ActionButton size="sm" variant="ghost" className="h-7 text-xs" action={setQuarantineStatusAction.bind(null, q._id.toString(), "reviewed")}>
                                Reviewed
                              </ActionButton>
                              <ActionButton size="sm" variant="ghost" className="h-7 text-xs" action={setQuarantineStatusAction.bind(null, q._id.toString(), "dismissed")}>
                                Dismiss
                              </ActionButton>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <CardContent>
                <p className="flex items-center gap-2 text-sm text-primary">
                  <ShieldCheck className="size-4" /> No open quarantined rows.
                </p>
              </CardContent>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function GroupList({ title, description, groups, showPhone, canMembers }: { title: string; description: string; groups: Group[]; showPhone: (p: string | null) => string | null; canMembers: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {groups.length ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {groups.map((g) => (
              <div key={g._id} className="rounded-xl border border-border p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs text-muted-foreground">{showPhone(g.members[0]?.phone ?? null)}</span>
                  <Badge variant="warning">{g.n} records</Badge>
                </div>
                <ul className="space-y-1.5">
                  {g.members.map((m) => (
                    <li key={m.memberId} className="flex items-center justify-between gap-2 text-sm">
                      {canMembers ? (
                        <Link href={`/admin/members/${m.memberId}`} className="font-medium hover:text-primary">
                          {titleCase(m.fullName)}
                        </Link>
                      ) : (
                        <span className="font-medium">{titleCase(m.fullName)}</span>
                      )}
                      <span className="text-right text-xs text-muted-foreground">
                        <span className="font-mono text-primary">{m.memberId}</span> · {titleCase(m.lga ?? "")} · {formatDate(m.registrationDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">None found. Run the duplicate scan after imports to refresh.</p>
        )}
      </CardContent>
    </Card>
  );
}
