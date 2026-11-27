import { NextResponse } from "next/server";
import { apiUser, isResponse } from "@/lib/auth/guard";
import { LIMITS } from "@/lib/security/rate-limit";
import { connectDB } from "@/lib/db/connect";
import { Member } from "@/lib/models";
import { env } from "@/lib/env";
import { buildFilter } from "@/lib/services/members";
import { MemberSearchSchema } from "@/lib/validation/members";
import { audit } from "@/lib/services/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const esc = (v: unknown) => {
  const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  // neutralise spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Streams the filtered member list as CSV (Excel-compatible, UTF-8 BOM).
 * Requires members.export; phone numbers are included only with
 * members.read_phone. Every export is audited with its filters and size.
 */
export async function GET(req: Request) {
  const user = await apiUser(req, "members.export", { limit: LIMITS.exportPerUser, bucket: "export" });
  if (isResponse(user)) return user;
  const parsed = MemberSearchSchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid filters" }, { status: 400 });
  await connectDB();
  const filter = buildFilter(parsed.data);
  const max = env().EXPORT_MAX_ROWS;
  const count = await Member.countDocuments(filter).maxTimeMS(20_000);
  if (count > max) {
    await audit(user, { action: "member.export", outcome: "denied", summary: `Export of ${count} rows exceeds limit ${max}`, metadata: { filters: parsed.data } });
    return NextResponse.json({ error: `This export would contain ${count.toLocaleString()} records, above the limit of ${max.toLocaleString()}. Narrow the filters (for example by LGA).` }, { status: 413 });
  }
  const withPhone = user.permissions.includes("members.read_phone");
  const cols: [string, (m: Record<string, unknown>) => unknown][] = [
    ["member_id", (m) => m.memberId],
    ["first_name", (m) => m.firstName],
    ["middle_name", (m) => m.middleName],
    ["last_name", (m) => m.lastName],
    ...(withPhone ? ([["home_phone", (m: Record<string, unknown>) => m.phone]] as [string, (m: Record<string, unknown>) => unknown][]) : []),
    ["state", (m) => m.state],
    ["lga", (m) => m.lga],
    ["ward", (m) => m.ward],
    ["registration_date", (m) => m.registrationDate],
    ["quality", (m) => (m.quality as { severity?: string })?.severity],
    ["flags", (m) => ((m.quality as { flags?: string[] })?.flags ?? []).join("; ")],
  ];
  await audit(user, {
    action: "member.export",
    summary: `Exported ${count.toLocaleString()} member records${withPhone ? " including phone numbers" : ""}`,
    metadata: { filters: parsed.data, rows: count, withPhone },
  });

  const cursor = Member.find(filter, { memberId: 1, firstName: 1, middleName: 1, lastName: 1, phone: 1, state: 1, lga: 1, ward: 1, registrationDate: 1, quality: 1 })
    .sort({ lga: 1, ward: 1, lastName: 1, firstName: 1 })
    .lean()
    .cursor({ batchSize: 2000 });
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode("﻿" + cols.map((c) => c[0]).join(",") + "\n"));
    },
    async pull(controller) {
      let chunk = "";
      for (let i = 0; i < 1000; i++) {
        const doc = await cursor.next();
        if (!doc) {
          if (chunk) controller.enqueue(encoder.encode(chunk));
          controller.close();
          await cursor.close();
          return;
        }
        chunk += cols.map(([, get]) => esc(get(doc as Record<string, unknown>))).join(",") + "\n";
      }
      controller.enqueue(encoder.encode(chunk));
    },
    async cancel() {
      await cursor.close();
    },
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="apc-lagos-members-${stamp}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
