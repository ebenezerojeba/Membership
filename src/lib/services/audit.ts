import "server-only";
import { connectDB } from "@/lib/db/connect";
import { AuditLog } from "@/lib/models";
import { requestInfo } from "@/lib/security/request";
import type { CurrentUser } from "@/lib/auth/session";

export type AuditEntry = {
  action: string;
  outcome?: "success" | "failure" | "denied";
  targetType?: string;
  targetId?: string;
  summary?: string;
  metadata?: Record<string, unknown>;
  actorEmail?: string;
};

/** Writes an audit record. Never throws: auditing must not break the request. */
export async function audit(actor: Pick<CurrentUser, "id" | "email" | "role"> | null, entry: AuditEntry) {
  try {
    await connectDB();
    let info = { ip: "", userAgent: "" };
    try {
      info = await requestInfo();
    } catch {
      /* outside a request (scripts) */
    }
    await AuditLog.create({
      at: new Date(),
      actorId: actor?.id,
      actorEmail: actor?.email ?? entry.actorEmail,
      actorRole: actor?.role,
      action: entry.action,
      outcome: entry.outcome ?? "success",
      targetType: entry.targetType,
      targetId: entry.targetId,
      summary: entry.summary,
      metadata: entry.metadata,
      ip: info.ip,
      userAgent: info.userAgent,
    });
  } catch (err) {
    console.error("[audit] failed to write audit log", err);
  }
}

export function maskPhone(p: string | null | undefined): string | null {
  if (!p) return p ?? null;
  return p.length > 4 ? `${"•".repeat(p.length - 4)}${p.slice(-4)}` : "••••";
}
