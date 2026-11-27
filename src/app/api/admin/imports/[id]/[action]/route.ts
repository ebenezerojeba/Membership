import { NextResponse } from "next/server";
import { apiUser, isResponse } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { ImportRowError } from "@/lib/models";
import { MEMBER_FIELDS } from "@/lib/import/normalize";
import { audit } from "@/lib/services/audit";
import { cancelImport, completeUpload, confirmImport, getJobView, postCommitRefresh, previewMapped, runSlice, saveMapping } from "@/lib/services/imports";
import { handleError } from "../../_errors";
import type { Permission } from "@/lib/auth/permissions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string; action: string }> };

const POST_PERMS: Record<string, Permission> = {
  complete: "imports.create",
  mapping: "imports.create",
  run: "imports.create",
  confirm: "imports.commit",
  cancel: "imports.create",
  refresh: "imports.commit",
};

export async function POST(req: Request, { params }: Ctx) {
  const { id, action } = await params;
  const perm = POST_PERMS[action];
  if (!perm) return NextResponse.json({ error: "Unknown action" }, { status: 404 });
  const user = await apiUser(req, perm, { limit: { limit: 300, window: 60 }, bucket: "imports" });
  if (isResponse(user)) return user;
  try {
    const body = req.headers.get("content-type")?.includes("application/json") ? await req.json() : {};
    switch (action) {
      case "complete":
        await completeUpload(user, id, body?.allowReimport === true);
        break;
      case "mapping":
        await saveMapping(user, id, body?.mapping ?? {});
        break;
      case "run": {
        const r = await runSlice(user, id);
        return NextResponse.json({ slice: r, job: await getJobView(id) });
      }
      case "confirm":
        await confirmImport(user, id, body?.policy);
        break;
      case "cancel":
        await cancelImport(user, id);
        break;
      case "refresh":
        return NextResponse.json({ refreshed: await postCommitRefresh(user, id), job: await getJobView(id) });
    }
    return NextResponse.json({ job: await getJobView(id) });
  } catch (e) {
    return handleError(e);
  }
}

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(req: Request, { params }: Ctx) {
  const { id, action } = await params;
  if (action === "status") {
    const user = await apiUser(req, "imports.read");
    if (isResponse(user)) return user;
    try {
      return NextResponse.json({ job: await getJobView(id) });
    } catch (e) {
      return handleError(e);
    }
  }
  if (action === "preview") {
    const user = await apiUser(req, "imports.create");
    if (isResponse(user)) return user;
    try {
      return NextResponse.json({ rows: await previewMapped(user, id) });
    } catch (e) {
      return handleError(e);
    }
  }
  if (action === "errors") {
    // quarantined rows contain raw personal data: needs import access AND member access
    const user = await apiUser(req, "imports.read", { limit: { limit: 20, window: 3600 }, bucket: "export" });
    if (isResponse(user)) return user;
    if (!user.permissions.includes("members.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (!/^[a-f0-9]{24}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
    await connectDB();
    const withPhone = user.permissions.includes("members.read_phone");
    const fields = MEMBER_FIELDS.filter((f) => withPhone || f !== "home_phone");
    const rows = await ImportRowError.find({ jobId: id }).sort({ row: 1 }).limit(100_000).lean();
    await audit(user, { action: "import.error_report", targetType: "ImportJob", targetId: id, summary: `Downloaded quarantine report (${rows.length} rows)` });
    const lines = [["row", "member_id", "issues", "status", ...fields.map((f) => `raw_${f}`)].join(",")];
    for (const r of rows) {
      const raw = (r.raw ?? {}) as Record<string, unknown>;
      lines.push([r.row, esc(r.memberId), esc(r.issues.join("; ")), r.status, ...fields.map((f) => esc(raw[f]))].join(","));
    }
    return new Response("﻿" + lines.join("\n"), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="import-${id}-quarantine.csv"`, "Cache-Control": "private, no-store" },
    });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 404 });
}
