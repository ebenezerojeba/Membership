"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Field, Input, Textarea } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/overlays";
import { saveSiteSettingsAction } from "./actions";
import type { PublicSettings } from "@/lib/services/public";

export function SiteSettingsForm({ initial }: { initial: PublicSettings }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const set = <K extends keyof PublicSettings>(section: K, key: keyof PublicSettings[K], value: unknown) => setS((p) => ({ ...p, [section]: { ...p[section], [key]: value } }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveSiteSettingsAction(s);
          if (r.ok) toast.success(r.message);
          else toast.error(r.error);
        });
      }}
      className="space-y-6"
    >
      <Card>
        <CardHeader>
          <CardTitle>Public contact details</CardTitle>
          <CardDescription>Shown on the home and contact pages. Leave blank until official details are confirmed.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Secretariat address" className="sm:col-span-2">
            <Textarea rows={2} value={s.contact.address} onChange={(e) => set("contact", "address", e.target.value)} />
          </Field>
          <Field label="Telephone">
            <Input value={s.contact.phone} onChange={(e) => set("contact", "phone", e.target.value)} />
          </Field>
          <Field label="Email">
            <Input type="email" value={s.contact.email} onChange={(e) => set("contact", "email", e.target.value)} />
          </Field>
          <Field label="Office hours" className="sm:col-span-2">
            <Input value={s.contact.hours} onChange={(e) => set("contact", "hours", e.target.value)} placeholder="e.g. Monday – Friday, 9:00 – 17:00" />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>About the chapter</CardTitle>
          <CardDescription>Official statements approved by the secretariat.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Field label="Introduction">
            <Textarea rows={3} value={s.about.intro} onChange={(e) => set("about", "intro", e.target.value)} />
          </Field>
          <Field label="Mission">
            <Textarea rows={3} value={s.about.mission} onChange={(e) => set("about", "mission", e.target.value)} />
          </Field>
          <Field label="Vision">
            <Textarea rows={3} value={s.about.vision} onChange={(e) => set("about", "vision", e.target.value)} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Public statistics</CardTitle>
          <CardDescription>Choose which aggregate figures the public website may show. Individual records are never public.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border">
          {(
            [
              ["showTotal", "Total membership", "The overall number of registered members."],
              ["showLgaBreakdown", "Membership by LGA", "Member counts for each of the 20 LGAs."],
              ["showWardCounts", "Membership by ward", "Member counts for each ward on LGA pages."],
              ["showTrend", "Registration trend", "Registrations per month and the registration period."],
            ] as const
          ).map(([k, label, desc]) => (
            <label key={k} className="flex cursor-pointer items-center justify-between gap-4 py-3">
              <span>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{desc}</span>
              </span>
              <Switch checked={s.publicStats[k]} onCheckedChange={(v) => set("publicStats", k, v)} />
            </label>
          ))}
        </CardContent>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />} Save settings
        </Button>
      </div>
    </form>
  );
}
