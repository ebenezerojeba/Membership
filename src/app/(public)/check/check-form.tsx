"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card, Field, Input } from "@/components/ui/primitives";
import { TurnstileWidget } from "./turnstile-widget";
import { checkAction, type CheckState } from "./actions";

export function CheckForm({ token, notice, siteKey }: { token: string; notice: string; siteKey: string | null }) {
  const [state, action, pending] = useActionState<CheckState, FormData>(checkAction, { token, attempt: 0 });
  // controlled, because React clears uncontrolled fields after a form action
  const [v, setV] = useState({ firstName: "", lastName: "", phone: "", consent: false });
  const [verified, setVerified] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const r = state.result;
  const err = r?.kind === "invalid" ? r.fieldErrors : {};

  useEffect(() => {
    if (state.attempt > 0) resultRef.current?.focus();
  }, [state.attempt]);

  return (
    <Card className="p-6 sm:p-8">
      <div ref={resultRef} tabIndex={-1} aria-live="polite" className="outline-none">
        {r?.kind === "match" && (
          <div className="mb-6 rounded-xl border border-primary/25 bg-primary-soft p-5 text-primary-strong">
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="size-5" /> You are on the membership register
            </p>
            <dl className="mt-4 grid grid-cols-[110px_1fr] gap-y-2 text-sm">
              <dt className="opacity-75">Name</dt>
              <dd className="font-semibold">{r.name}</dd>
              <dt className="opacity-75">LGA</dt>
              <dd>{r.lga}</dd>
              <dt className="opacity-75">Ward</dt>
              <dd>{r.ward}</dd>
              {r.registered && (
                <>
                  <dt className="opacity-75">Registered</dt>
                  <dd>{r.registered}</dd>
                </>
              )}
            </dl>
            <p className="mt-4 text-sm leading-relaxed">
              This confirms only that you are on the register. It does not show whether your dues are paid. Under Article 9.3 of the party constitution, only fully registered and financially up-to-date members may vote or be voted for.
            </p>
            <button type="button" className="mt-4 text-sm font-semibold underline underline-offset-4" onClick={() => window.location.assign("/check")}>
              Clear this result
            </button>
          </div>
        )}
        {r?.kind === "none" && (
          <Alert variant="warning" className="mb-6">
            <Info />
            <span>We couldn&apos;t confirm a record with those details. This doesn&apos;t necessarily mean you are not a member: your name or phone number may be recorded differently. Please contact your ward secretariat.</span>
          </Alert>
        )}
        {r && ["limited", "expired", "off", "error", "invalid", "unverified"].includes(r.kind) && (
          <Alert variant={r.kind === "expired" ? "info" : "danger"} className="mb-6">
            <AlertCircle />
            <span>
              {r.kind === "limited" && "Too many checks have been made. Please try again in an hour."}
              {r.kind === "expired" && "The form needed refreshing. Your details are still here: please press the button again."}
              {r.kind === "unverified" && "We could not complete the security check. Your details are still here: please wait for it to finish, then try again."}
              {r.kind === "off" && "Membership checking is not available at the moment."}
              {r.kind === "error" && "Something went wrong. Please try again in a few minutes."}
              {r.kind === "invalid" && "Please correct the highlighted fields."}
            </span>
          </Alert>
        )}
      </div>

      {r?.kind !== "match" && (
        <form action={action} className="space-y-5" noValidate autoComplete="off">
          <input type="hidden" name="token" value={state.token} />
          <div className="absolute -left-[9999px]" aria-hidden="true">
            <label>
              Leave this empty
              <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
            </label>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="First name" htmlFor="firstName" error={err.firstName}>
              <Input id="firstName" name="firstName" required maxLength={60} value={v.firstName} onChange={(e) => setV({ ...v, firstName: e.target.value })} />
            </Field>
            <Field label="Last name (surname)" htmlFor="lastName" error={err.lastName}>
              <Input id="lastName" name="lastName" required maxLength={60} value={v.lastName} onChange={(e) => setV({ ...v, lastName: e.target.value })} />
            </Field>
          </div>
          <Field label="Phone number you registered with" htmlFor="phone" error={err.phone} hint="For example 08031234567">
            <Input id="phone" name="phone" type="tel" inputMode="tel" required maxLength={25} value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} />
          </Field>
          <div className="rounded-xl bg-muted p-4 text-sm leading-relaxed text-muted-foreground">
            <p className="mb-1 font-semibold text-foreground">Privacy notice</p>
            <p className="whitespace-pre-line">{notice}</p>
          </div>
          <div>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" name="consent" checked={v.consent} onChange={(e) => setV({ ...v, consent: e.target.checked })} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" />
              <span>I am checking my own record, and I agree to my details being used for this check.</span>
            </label>
            {err.consent && <p className="mt-1.5 text-xs font-medium text-signal">{err.consent}</p>}
          </div>
          {siteKey && <TurnstileWidget key={state.attempt} siteKey={siteKey} onReady={setVerified} />}
          <Button type="submit" size="lg" className="w-full" disabled={pending || (!!siteKey && !verified)}>
            {pending ? <Loader2 className="animate-spin" /> : <Search />}
            {pending ? "Checking…" : "Check my membership"}
          </Button>
        </form>
      )}
    </Card>
  );
}
