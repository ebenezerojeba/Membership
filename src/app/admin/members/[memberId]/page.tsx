import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Phone, MapPin, CalendarDays, FileSpreadsheet, History, Users2, ShieldAlert, CheckCircle2, Lock } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { getMemberDetail } from "@/lib/services/members";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/admin/action-button";
import { EditMemberDialog } from "./edit-dialog";
import { acknowledgeAction } from "./actions";
import { QUALITY_FLAGS, QUALITY_FLAG_LABELS, type QualityFlag } from "@/lib/import/normalize";
import { lgaByCode, titleCase } from "@/lib/geo/reference";
import { formatDate, formatDateTime, initials } from "@/lib/utils";

export const metadata: Metadata = { title: "Member record" };

const FIELD_LABELS: Record<string, string> = { firstName: "First name", middleName: "Middle name", lastName: "Last name", phone: "Phone", lga: "LGA", ward: "Ward", registrationDate: "Registration date" };

export default async function MemberPage({ params }: { params: Promise<{ memberId: string }> }) {
  const user = await requireUser("members.read");
  const { memberId } = await params;
  if (!/^[A-Za-z0-9\-/]{3,40}$/.test(memberId)) notFound();
  const m = await getMemberDetail(user, memberId);
  if (!m) notFound();
  const canPhone = user.permissions.includes("members.read_phone");
  const canEdit = user.permissions.includes("members.update");
  const canResolve = user.permissions.includes("quality.resolve");
  const warnings = m.flags.filter((f) => QUALITY_FLAGS[f as QualityFlag] === "warning");
  const infos = m.flags.filter((f) => QUALITY_FLAGS[f as QualityFlag] === "info");
  const openWarnings = warnings.filter((f) => !m.acknowledged.includes(f));
  const lgaRef = m.lgaCode ? lgaByCode(m.lgaCode) : undefined;

  return (
    <div className="animate-fade-up space-y-6">
      <Link href="/admin/members" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Membership Directory
      </Link>

      <Card className="overflow-hidden">
        <div className="bg-stripe-flag h-1" />
        <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-primary-soft font-display text-2xl font-semibold text-primary-strong">{initials(m.fullName)}</span>
            <div>
              <h1 className="font-display text-3xl font-semibold leading-tight">{titleCase(m.fullName)}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-medium text-primary">{m.memberId}</span>
                {m.severity === "warning" && openWarnings.length ? <Badge variant="warning">Needs review</Badge> : <Badge variant="success">No open issues</Badge>}
                {m.isComplete ? <Badge variant="neutral">Complete</Badge> : <Badge variant="danger">Incomplete</Badge>}
                {m.corrected && <Badge variant="info">Corrected</Badge>}
              </div>
            </div>
          </div>
          {canEdit && <EditMemberDialog member={m} canPhone={canPhone} />}
        </div>
        <div className="grid border-t border-border sm:grid-cols-2 lg:grid-cols-4">
          <Fact icon={<Phone />} label="Phone">
            {canPhone ? (m.phone ? <span className="font-mono">{m.phone}</span> : <span className="text-muted-foreground">Not available</span>) : (
              <span className="flex items-center gap-1 text-muted-foreground">
                <Lock className="size-3.5" /> Restricted
              </span>
            )}
          </Fact>
          <Fact icon={<MapPin />} label="LGA · Ward">
            <Link className="hover:text-primary" href={lgaRef ? `/admin/geography/${lgaRef.slug}` : "#"}>
              {titleCase(m.lga ?? "—")}
            </Link>
            <span className="block text-sm text-muted-foreground">
              {m.wardCode && <span className="font-mono">{m.wardCode} · </span>}
              {titleCase(m.ward ?? "—")}
            </span>
          </Fact>
          <Fact icon={<CalendarDays />} label="Registered">
            {formatDate(m.registrationDate, { dateStyle: "long" })}
          </Fact>
          <Fact icon={<FileSpreadsheet />} label="Imported from">
            {m.source.fileName ? (
              <>
                {m.source.jobId ? (
                  <Link href={`/admin/imports/${m.source.jobId}`} className="block truncate hover:text-primary">
                    {m.source.fileName}
                  </Link>
                ) : (
                  m.source.fileName
                )}
                <span className="block text-sm text-muted-foreground">Row {m.source.row?.toLocaleString()}</span>
              </>
            ) : (
              <span className="text-muted-foreground">Created manually</span>
            )}
          </Fact>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Record details</CardTitle>
              <CardDescription>Current values. Fields corrected by administrators are marked.</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-border rounded-lg border border-border">
                {[
                  ["Member ID", <span key="id" className="font-mono">{m.memberId}</span>, null],
                  ["First name", m.firstName, "firstName"],
                  ["Middle name", m.middleName, "middleName"],
                  ["Last name", m.lastName, "lastName"],
                  ["Phone", canPhone ? <span key="ph" className="font-mono">{m.phone ?? "—"}</span> : "Restricted", "phone"],
                  ["State", m.state, null],
                  ["LGA", m.lga, "lga"],
                  ["Ward", m.ward, "ward"],
                  ["Registration date", formatDate(m.registrationDate, { dateStyle: "long" }), "registrationDate"],
                ].map(([label, value, key]) => (
                  <div key={label as string} className="grid grid-cols-[150px_1fr] gap-3 px-4 py-2.5 text-sm">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="flex items-center gap-2 break-words">
                      {value || <span className="text-muted-foreground">—</span>}
                      {key && m.correctedFields.includes(key as string) && <Badge variant="info">corrected</Badge>}
                    </dd>
                  </div>
                ))}
              </dl>
              {m.source.raw && Object.keys(m.source.raw).length > 0 && (
                <div className="mt-4 rounded-lg bg-muted/60 p-4 text-sm">
                  <p className="mb-2 font-semibold">Original source values (before normalisation)</p>
                  <dl className="space-y-1">
                    {Object.entries(m.source.raw).map(([k, v]) => (
                      <div key={k} className="flex gap-3">
                        <dt className="w-36 shrink-0 font-mono text-xs text-muted-foreground">{k}</dt>
                        <dd className="font-mono text-xs">{v === null ? "(empty)" : `“${v}”`}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="size-4 text-muted-foreground" /> Correction history
              </CardTitle>
              <CardDescription>Administrative changes are kept separately from the imported source data.</CardDescription>
            </CardHeader>
            <CardContent>
              {m.corrections.length ? (
                <ol className="relative space-y-5 border-l border-border pl-5">
                  {m.corrections.map((c, i) => (
                    <li key={i} className="relative">
                      <span className="absolute -left-[25px] top-1 size-2.5 rounded-full border-2 border-card bg-primary" />
                      <p className="text-sm">
                        <strong>{FIELD_LABELS[c.field] ?? c.field}</strong>: <span className="text-muted-foreground line-through">{fmtVal(c.field, c.from)}</span> → <span className="font-medium">{fmtVal(c.field, c.to)}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {c.byName} · {formatDateTime(c.at)}
                      </p>
                      {c.reason && <p className="mt-1 rounded-md bg-muted px-2.5 py-1.5 text-xs">{c.reason}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No corrections. All values are as imported.</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-muted-foreground" /> Data quality
              </CardTitle>
              <CardDescription>Checks applied at import and after every correction.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {warnings.length === 0 && infos.length === 0 && (
                <p className="flex items-center gap-2 text-sm text-primary">
                  <CheckCircle2 className="size-4" /> No quality issues.
                </p>
              )}
              {warnings.map((f) => (
                <div key={f} className="flex items-center justify-between gap-2 rounded-lg border border-warning/25 bg-warning-soft px-3 py-2 text-sm text-warning">
                  <span>{QUALITY_FLAG_LABELS[f as QualityFlag] ?? f}</span>
                  {m.acknowledged.includes(f) && <Badge variant="neutral">reviewed</Badge>}
                </div>
              ))}
              {infos.map((f) => (
                <div key={f} className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
                  {QUALITY_FLAG_LABELS[f as QualityFlag] ?? f}
                </div>
              ))}
              {canResolve && openWarnings.length > 0 && (
                <ActionButton variant="secondary" size="sm" action={acknowledgeAction.bind(null, m.memberId, openWarnings, "Reviewed from member page")}>
                  <CheckCircle2 /> Mark warnings as reviewed
                </ActionButton>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users2 className="size-4 text-muted-foreground" /> Possible duplicates
              </CardTitle>
              <CardDescription>Other records with the same phone number, or the same name and phone.</CardDescription>
            </CardHeader>
            <CardContent>
              {m.related.length ? (
                <ul className="space-y-2">
                  {m.related.map((r) => (
                    <li key={r.memberId}>
                      <Link href={`/admin/members/${r.memberId}`} className="block rounded-lg border border-border p-3 hover:bg-muted/50">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium">{titleCase(r.fullName)}</span>
                          <Badge variant={r.reason.startsWith("Same name") ? "danger" : "warning"}>{r.reason}</Badge>
                        </div>
                        <p className="mt-1 font-mono text-xs text-primary">{r.memberId}</p>
                        <p className="text-xs text-muted-foreground">
                          {titleCase(r.lga ?? "")} · {titleCase(r.ward ?? "")} · {formatDate(r.registrationDate)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No matching records found.</p>
              )}
            </CardContent>
          </Card>
          <p className="px-1 text-xs text-muted-foreground">
            Record created {formatDateTime(m.createdAt)} · last updated {formatDateTime(m.updatedAt)}. Your view of this record has been logged.
          </p>
          <Button asChild variant="link" className="px-1">
            <Link href={`/admin/members?lga=${encodeURIComponent(m.lga ?? "")}&ward=${encodeURIComponent(m.ward ?? "")}`}>Other members in this ward →</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

function fmtVal(field: string, v: string | null) {
  if (v === null || v === "") return "(empty)";
  if (field === "registrationDate") return formatDate(v);
  return v;
}

function Fact({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-border p-5 sm:[&:not(:last-child)]:border-r">
      <span className="mt-0.5 text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
        <div className="mt-1 font-medium">{children}</div>
      </div>
    </div>
  );
}
