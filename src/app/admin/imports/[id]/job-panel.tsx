"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Play, CheckCircle2, AlertTriangle, XCircle, Download, ShieldCheck, Ban, FileWarning, RefreshCw, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge, Alert, Progress, NativeSelect } from "@/components/ui/primitives";
import { StatCard } from "@/components/admin/page-header";
import { Stepper } from "../new/uploader";
import { MEMBER_FIELDS, QUALITY_FLAGS, QUALITY_FLAG_LABELS, type QualityFlag } from "@/lib/import/normalize";
import { formatBytes, formatDate, formatDateTime, formatNumber, formatPercent } from "@/lib/utils";
import type { JobView } from "@/lib/services/imports";

type PreviewRow = { row: number; ok: boolean; issues: string[]; memberId: string | null; name: string | null; phone: string | null; lga: string | null; ward: string | null; registrationDate: string | null };

const STEP_BY_STATUS: Record<string, number> = { uploading: 1, uploaded: 2, analyzing: 3, analyzed: 4, committing: 5, completed: 6, failed: 6, cancelled: 6 };

async function call(url: string, body?: unknown) {
  const r = await fetch(url, body === undefined ? { method: "GET", cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(json.error ?? `Request failed (${r.status})`), { status: r.status });
  return json;
}

export function JobPanel({ initial, canCommit, canMembers }: { initial: JobView; canCommit: boolean; canMembers: boolean }) {
  const [job, setJob] = useState<JobView>(initial);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>(initial.mapping);
  const [preview, setPreview] = useState<PreviewRow[] | null>(null);
  const [policy, setPolicy] = useState<"skip_existing" | "update_source">("skip_existing");
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const stopRef = useRef(false);
  const router = useRouter();
  const base = `/api/admin/imports/${job.id}`;

  const loadPreview = useCallback(async () => {
    try {
      const r = await call(`${base}/preview`);
      setPreview(r.rows);
    } catch {
      setPreview([]);
    }
  }, [base]);

  useEffect(() => {
    if (initial.status !== "uploaded") return;
    const t = setTimeout(() => void loadPreview(), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshAnalytics = useCallback(async () => {
    setRefreshing(true);
    try {
      const r = await call(`${base}/refresh`, {});
      toast.success(`Analytics refreshed — ${formatNumber(r.refreshed.members)} members in the register`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [base]);

  const runLoop = useCallback(async () => {
    setRunning(true);
    setRunError(null);
    stopRef.current = false;
    let failures = 0;
    let lastStatus = "";
    while (!stopRef.current) {
      try {
        const r = await call(`${base}/run`, {});
        setJob(r.job);
        failures = 0;
        lastStatus = r.job.status;
        if (r.slice.done) break;
      } catch (e) {
        const err = e as Error & { status?: number };
        if (err.status === 409 && /already working/i.test(err.message)) {
          await new Promise((res) => setTimeout(res, 3000));
          continue;
        }
        if (++failures >= 3 || (err.status && err.status < 500)) {
          setRunError(err.message);
          break;
        }
        await new Promise((res) => setTimeout(res, failures * 2000));
      }
    }
    setRunning(false);
    if (lastStatus === "completed") {
      toast.success("Import completed");
      await refreshAnalytics();
      router.refresh();
    } else if (lastStatus === "analyzed") toast.success("Validation finished — review the summary");
  }, [base, refreshAnalytics, router]);

  // Auto-resume work that is in progress when the page opens
  useEffect(() => {
    const resume = initial.status === "analyzing" || (initial.status === "committing" && canCommit);
    const t = resume ? setTimeout(() => void runLoop(), 0) : undefined;
    return () => {
      if (t) clearTimeout(t);
      stopRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveMappingAndValidate = async () => {
    setBusy(true);
    try {
      const r = await call(`${base}/mapping`, { mapping });
      setJob(r.job);
      void runLoop();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveMappingOnly = async () => {
    try {
      await call(`${base}/mapping`, { mapping });
      await loadPreview();
      toast.success("Mapping saved — preview updated");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const confirm = async () => {
    setBusy(true);
    try {
      const r = await call(`${base}/confirm`, { policy });
      setJob(r.job);
      void runLoop();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!window.confirm("Cancel this import? Validated rows will be discarded; nothing has been written to the register.")) return;
    try {
      const r = await call(`${base}/cancel`, {});
      setJob(r.job);
      toast.success("Import cancelled");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const s = job.summary;
  const step = STEP_BY_STATUS[job.status] ?? 0;
  const statusBadge =
    job.status === "completed" ? <Badge variant="success">Completed</Badge> : job.status === "failed" ? <Badge variant="danger">Failed</Badge> : job.status === "cancelled" ? <Badge variant="neutral">Cancelled</Badge> : <Badge variant="warning">{job.status}</Badge>;

  return (
    <div className="space-y-6">
      <Stepper current={step} />
      <Card className="flex flex-wrap items-center gap-x-8 gap-y-3 p-5 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">File</p>
          <p className="font-semibold">{job.fileName}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Size</p>
          <p className="font-medium">{formatBytes(job.fileSize)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Source</p>
          <p className="font-medium uppercase">
            {job.fileType} · {job.origin}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Started by</p>
          <p className="font-medium">
            {job.createdByName} · {formatDateTime(job.createdAt)}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {statusBadge}
          {["uploading", "uploaded", "analyzing", "analyzed"].includes(job.status) && !running && (
            <Button size="sm" variant="ghost" onClick={cancel}>
              <Ban /> Cancel import
            </Button>
          )}
        </div>
      </Card>

      {runError && (
        <Alert variant="danger">
          <AlertTriangle />
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3">
            <span>{runError}</span>
            <Button size="sm" variant="secondary" onClick={() => void runLoop()}>
              <RefreshCw /> Resume from checkpoint
            </Button>
          </div>
        </Alert>
      )}

      {job.status === "uploading" && (
        <Alert variant="warning">
          <AlertTriangle />
          <span>
            The upload did not finish ({job.upload.received} of {job.upload.total} parts received). Start a new import and upload the file again.
          </span>
        </Alert>
      )}

      {/* ── Mapping ─────────────────────────────────────────────── */}
      {job.status === "uploaded" && (
        <Card>
          <CardHeader>
            <CardTitle>Map columns</CardTitle>
            <CardDescription>
              Match each register field to a column in your file. We detected {job.headers.length} columns. Unmapped optional fields are imported as empty and flagged.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {MEMBER_FIELDS.map((f) => (
                <label key={f} className="flex flex-col gap-1.5">
                  <span className="flex items-center justify-between font-mono text-xs font-semibold">
                    {f}
                    {f === "member_id" && <span className="font-sans text-[10px] font-bold uppercase text-signal">required</span>}
                  </span>
                  <NativeSelect value={mapping[f] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value }))}>
                    <option value="">— not in file —</option>
                    {job.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              ))}
            </div>
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-sm font-semibold">Preview — first rows after normalisation</h4>
                <Button size="sm" variant="ghost" onClick={saveMappingOnly}>
                  <RefreshCw /> Update preview
                </Button>
              </div>
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-muted/60 text-left text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Member ID</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Phone</th>
                      <th className="px-3 py-2">LGA / Ward</th>
                      <th className="px-3 py-2">Registered</th>
                      <th className="px-3 py-2">Checks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview === null && (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                          <Loader2 className="mx-auto size-4 animate-spin" />
                        </td>
                      </tr>
                    )}
                    {preview?.map((p) => (
                      <tr key={p.row} className={p.ok ? "" : "bg-signal-soft/50"}>
                        <td className="px-3 py-2 font-mono text-muted-foreground">{p.row}</td>
                        <td className="px-3 py-2 font-mono">{p.memberId ?? "—"}</td>
                        <td className="px-3 py-2">{p.name ?? "—"}</td>
                        <td className="px-3 py-2 font-mono">{p.phone ?? "—"}</td>
                        <td className="px-3 py-2">
                          {p.lga ?? "—"} / {p.ward ?? "—"}
                        </td>
                        <td className="px-3 py-2">{formatDate(p.registrationDate)}</td>
                        <td className="px-3 py-2">
                          {p.issues.filter((i) => QUALITY_FLAGS[i as QualityFlag] !== "info").length ? (
                            <span className="text-warning">{p.issues.filter((i) => QUALITY_FLAGS[i as QualityFlag] !== "info").map((i) => QUALITY_FLAG_LABELS[i as QualityFlag] ?? i).join(", ")}</span>
                          ) : (
                            <span className="text-primary">OK</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <Button size="lg" onClick={saveMappingAndValidate} disabled={busy || !mapping.member_id}>
                {busy ? <Loader2 className="animate-spin" /> : <Play />} Validate all rows
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Progress ────────────────────────────────────────────── */}
      {(job.status === "analyzing" || job.status === "committing") && (
        <Card className="p-6">
          <div className="flex items-center gap-3">
            {running ? <Loader2 className="size-5 animate-spin text-primary" /> : <AlertTriangle className="size-5 text-warning" />}
            <div className="flex-1">
              <p className="font-semibold">{job.status === "analyzing" ? "Validating rows…" : "Writing records to the register…"}</p>
              <p className="text-sm text-muted-foreground">
                {job.status === "analyzing"
                  ? `${formatNumber(job.progress.rowsRead)} rows checked (last row ${formatNumber(job.progress.checkpointRow)})`
                  : `${formatNumber(job.progress.rowsCommitted)} of ${formatNumber(s?.validRows ?? 0)} rows committed`}
                {" · "}processing in resumable batches; you can leave this page and come back.
              </p>
            </div>
            {!running && (job.status === "analyzing" || canCommit) && (
              <Button onClick={() => void runLoop()}>
                <Play /> Resume
              </Button>
            )}
          </div>
          {job.status === "committing" && <Progress value={((job.progress.rowsCommitted || 0) / Math.max(1, s?.validRows ?? 1)) * 100} className="mt-4" />}
          {job.status === "committing" && !canCommit && <p className="mt-3 text-sm text-muted-foreground">An administrator with commit permission must keep this page open (or resume it) to finish.</p>}
        </Card>
      )}

      {/* ── Summary ─────────────────────────────────────────────── */}
      {s && ["analyzed", "committing", "completed"].includes(job.status) && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Rows in file" value={formatNumber(s.totalRows)} />
            <StatCard label="New records" value={formatNumber(s.newRecords)} tone="success" sub={`${formatNumber(s.existingInDb)} member IDs already in the register`} />
            <StatCard label="With warnings" value={formatNumber(s.warningRows)} tone="warning" sub={`${formatPercent(s.completeRows, s.validRows)} of importable rows complete`} />
            <StatCard label="Quarantined" value={formatNumber(s.quarantinedRows)} tone={s.quarantinedRows ? "danger" : "default"} sub={`${formatNumber(s.duplicateInFile)} duplicate IDs within the file`} />
          </div>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Quality checks</CardTitle>
                <CardDescription>Rows carrying each flag. Warnings are imported and listed for review; nothing is silently changed or dropped.</CardDescription>
              </CardHeader>
              <ul className="divide-y divide-border border-t border-border">
                {Object.entries(s.flagCounts)
                  .sort((a, b) => b[1] - a[1])
                  .map(([f, n]) => (
                    <li key={f} className="flex items-center justify-between gap-3 px-5 py-2 text-sm">
                      <span className="flex items-center gap-2">
                        <span className={`size-2 rounded-full ${QUALITY_FLAGS[f as QualityFlag] === "error" ? "bg-signal" : QUALITY_FLAGS[f as QualityFlag] === "warning" ? "bg-warning" : "bg-info"}`} />
                        {QUALITY_FLAG_LABELS[f as QualityFlag] ?? f}
                      </span>
                      <span className="font-mono tabular">{formatNumber(n)}</span>
                    </li>
                  ))}
                {!Object.keys(s.flagCounts).length && <li className="px-5 py-4 text-sm text-primary">No issues found.</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Missing values</CardTitle>
                <CardDescription>Empty cells per field across the file</CardDescription>
              </CardHeader>
              <ul className="divide-y divide-border border-t border-border">
                {MEMBER_FIELDS.map((f) => (
                  <li key={f} className="flex items-center justify-between px-5 py-2 text-sm">
                    <span className="font-mono text-xs">{f}</span>
                    <span className="font-mono tabular">{formatNumber(s.missingCounts[f] ?? 0)}</span>
                  </li>
                ))}
              </ul>
              {s.quarantinedRows > 0 && canMembers && (
                <CardContent className="border-t border-border pt-4">
                  <Button asChild variant="secondary" size="sm">
                    <a href={`/api/admin/imports/${job.id}/errors`}>
                      <FileWarning /> Download quarantine report
                    </a>
                  </Button>
                </CardContent>
              )}
            </Card>
          </div>
        </>
      )}

      {/* ── Confirmation ────────────────────────────────────────── */}
      {job.status === "analyzed" && s && (
        <Card className="border-primary/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" /> Confirm import
            </CardTitle>
            <CardDescription>Review the summary above. Records are written in batches of 1,000; the import can be resumed if interrupted and never duplicates a member ID.</CardDescription>
          </CardHeader>
          <CardContent>
            {canCommit ? (
              <div className="space-y-4">
                <fieldset className="grid gap-3 md:grid-cols-2">
                  {(
                    [
                      ["skip_existing", "Add new members only", `Insert ${formatNumber(s.newRecords)} new member IDs. The ${formatNumber(s.existingInDb)} records that already exist are left untouched.`],
                      ["update_source", "Add new and refresh existing", "Insert new members and update imported fields of existing ones. Fields corrected by administrators are never overwritten."],
                    ] as const
                  ).map(([v, title, desc]) => (
                    <label key={v} className={`cursor-pointer rounded-xl border p-4 transition-colors ${policy === v ? "border-primary bg-primary-soft/50" : "border-border hover:bg-muted/50"}`}>
                      <div className="flex items-center gap-2">
                        <input type="radio" name="policy" value={v} checked={policy === v} onChange={() => setPolicy(v)} className="accent-[var(--primary)]" />
                        <span className="font-semibold">{title}</span>
                      </div>
                      <p className="mt-1.5 pl-6 text-sm text-muted-foreground">{desc}</p>
                    </label>
                  ))}
                </fieldset>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" />
                  I have reviewed the validation summary and confirm this file comes from an authorised party source.
                </label>
                <div className="flex justify-end">
                  <Button size="lg" disabled={!ack || busy} onClick={confirm}>
                    {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Commit {formatNumber(policy === "skip_existing" ? s.newRecords : s.validRows)} records
                  </Button>
                </div>
              </div>
            ) : (
              <Alert variant="info">
                <ShieldCheck />
                <span>This import is validated and waiting for confirmation by an Admin or Super Admin.</span>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      {/* ── Final report ────────────────────────────────────────── */}
      {job.status === "completed" && job.result && (
        <Card className="border-primary/30 bg-primary-soft/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="size-5 text-primary" /> Import completed
            </CardTitle>
            <CardDescription>Finished {formatDateTime(job.completedAt)} · policy: {job.policy === "skip_existing" ? "add new members only" : "add new and refresh existing"}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-4">
              {[
                ["Inserted", job.result.inserted],
                ["Updated", job.result.updated],
                ["Skipped (already existed)", job.result.skippedExisting],
                ["Quarantined", s?.quarantinedRows ?? 0],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-lg bg-card p-4">
                  <p className="text-xs text-muted-foreground">{l}</p>
                  <p className="mt-1 font-display text-2xl font-semibold tabular">{formatNumber(v as number)}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {canMembers && (
                <Button asChild>
                  <Link href="/admin/members">
                    <Users /> Open directory
                  </Link>
                </Button>
              )}
              {canCommit && (
                <Button variant="secondary" onClick={refreshAnalytics} disabled={refreshing}>
                  {refreshing ? <Loader2 className="animate-spin" /> : <RefreshCw />} Refresh analytics
                </Button>
              )}
              {(s?.quarantinedRows ?? 0) > 0 && canMembers && (
                <Button asChild variant="secondary">
                  <a href={`/api/admin/imports/${job.id}/errors`}>
                    <Download /> Quarantine report
                  </a>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {(job.status === "failed" || job.status === "cancelled") && (
        <Alert variant={job.status === "failed" ? "danger" : "neutral"}>
          <XCircle />
          <span>
            {job.status === "failed" ? "This import failed" : "This import was cancelled"}
            {job.error ? `: ${job.error}` : "."} No partial changes need to be undone — staged rows were discarded.
          </span>
        </Alert>
      )}
    </div>
  );
}
