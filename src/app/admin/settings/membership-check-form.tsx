"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Field, Textarea } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/overlays";
import { formatNumber } from "@/lib/utils";
import { saveMembershipCheckAction } from "./actions";

const DRAFT =
  "The APC Lagos secretariat uses the name and phone number you enter only to look for your own record on the membership register. What you type is not saved. If a single record matches, your first name, surname initial, LGA, ward and registration month are shown on your screen. You may contact the secretariat to ask about, correct or object to the use of your data.";

export function MembershipCheckForm({ initial, totals }: { initial: { enabled: boolean; notice: string }; totals: { matched: number; unmatched: number; blocked: number } }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [notice, setNotice] = useState(initial.notice);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Public membership check</CardTitle>
        <CardDescription>Lets members confirm their own record at /check with first name, last name and registered phone number. Turn it on only with the secretariat&apos;s approval.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span className="text-sm font-medium">{enabled ? "On: anyone can open the page" : "Off: the page does not exist for visitors"}</span>
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Public membership check" />
        </label>
        <Field label="Privacy notice (required)" hint="Shown above the consent box. Must be approved by the secretariat or its data protection officer.">
          <Textarea rows={6} value={notice} onChange={(e) => setNotice(e.target.value)} maxLength={2000} />
        </Field>
        {!notice && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setNotice(DRAFT)}>
            Insert draft wording for review
          </Button>
        )}
        <p className="text-sm text-muted-foreground">
          Last 30 days: {formatNumber(totals.matched)} confirmed · {formatNumber(totals.unmatched)} not confirmed · {formatNumber(totals.blocked)} blocked. Only these totals are kept.
        </p>
        <div className="flex justify-end">
          <Button
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await saveMembershipCheckAction({ enabled, notice });
                if (r.ok) toast.success(r.message);
                else toast.error(r.error);
                router.refresh();
              })
            }
          >
            {pending ? <Loader2 className="animate-spin" /> : <Save />} Save membership check
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
