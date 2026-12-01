import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, Monitor, ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/guard";
import { connectDB } from "@/lib/db/connect";
import { Session } from "@/lib/models";
import { env } from "@/lib/env";
import { getSiteSettings } from "@/lib/services/public";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/admin/action-button";
import { revokeSessionAction } from "./actions";
import { SiteSettingsForm } from "./site-settings-form";
import { MembershipCheckForm } from "./membership-check-form";
import { checkTotals, getCheckSettings } from "@/lib/services/membership-check";
import { formatDateTime, formatNumber } from "@/lib/utils";

export const metadata: Metadata = { title: "Settings" };

function deviceLabel(ua: string | undefined) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return `${browser}${os ? ` on ${os}` : ""}`;
}

export default async function SettingsPage() {
  const user = await requireUser();
  await connectDB();
  const canSite = user.permissions.includes("settings.manage");
  const [sessions, site, check, totals] = await Promise.all([
    Session.find({ userId: user.id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).limit(20).lean(),
    canSite ? getSiteSettings() : null,
    canSite ? getCheckSettings() : null,
    canSite ? checkTotals() : null,
  ]);
  const e = env();
  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Administration" title="Settings" description="Your account, sessions and — for Super Admins — the public website." />
      <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>My account</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Name</span>
                <span className="font-medium">{user.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Email</span>
                <span className="font-medium">{user.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Role</span>
                <Badge variant="default">{user.roleName}</Badge>
              </div>
              <Button asChild variant="secondary" className="mt-2 w-full">
                <Link href="/change-password">
                  <KeyRound /> Change password
                </Link>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Active sessions</CardTitle>
              <CardDescription>Devices currently signed in to your account.</CardDescription>
            </CardHeader>
            <ul className="divide-y divide-border border-t border-border">
              {sessions.map((s) => (
                <li key={s._id.toString()} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div className="flex items-center gap-3">
                    <Monitor className="size-4 text-muted-foreground" />
                    <div>
                      <p className="font-medium">
                        {deviceLabel(s.userAgent)} {s._id.toString() === user.sessionId && <Badge variant="success">this device</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {s.ip} · last active {formatDateTime(s.lastSeenAt)}
                      </p>
                    </div>
                  </div>
                  {s._id.toString() !== user.sessionId && (
                    <ActionButton size="sm" variant="ghost" action={revokeSessionAction.bind(null, s._id.toString())}>
                      Sign out
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" /> Security policy
              </CardTitle>
              <CardDescription>Configured through server environment variables.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {[
                ["Session idle timeout", `${e.SESSION_IDLE_MINUTES} minutes`],
                ["Maximum session length", `${e.SESSION_MAX_HOURS} hours`],
                ["Account lock", "5 failed attempts → 15 minutes"],
                ["Export limit", `${formatNumber(e.EXPORT_MAX_ROWS)} rows per export`],
                ["Web upload limit", `CSV ${e.IMPORT_UPLOAD_MAX_MB} MB · Excel ${Math.min(e.IMPORT_XLSX_MAX_MB, e.IMPORT_UPLOAD_MAX_MB)} MB`],
                ["Password policy", "12+ chars, mixed case, number, symbol"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="text-right font-medium">{v}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        <div>{check && totals && <MembershipCheckForm initial={check} totals={totals} />}{site ? <SiteSettingsForm initial={site} /> : <Card className="p-6 text-sm text-muted-foreground">Public website settings can be changed by Super Admins.</Card>}</div>
      </div>
    </div>
  );
}
