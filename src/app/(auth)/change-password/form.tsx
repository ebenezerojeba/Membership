"use client";

import { useActionState } from "react";
import { Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input, Alert } from "@/components/ui/primitives";
import { changePasswordAction, logoutAction, type FormState } from "../actions";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(changePasswordAction, undefined);
  return (
    <>
      <form action={action} className="mt-8 space-y-5" noValidate>
        {state?.error && (
          <Alert variant="danger">
            <AlertCircle />
            <span>{state.error}</span>
          </Alert>
        )}
        <Field label="Current (temporary) password" htmlFor="current" error={state?.fieldErrors?.current}>
          <Input id="current" name="current" type="password" autoComplete="current-password" required />
        </Field>
        <Field label="New password" htmlFor="password" error={state?.fieldErrors?.password} hint="At least 12 characters with upper- and lower-case letters, a number and a symbol.">
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <Field label="Confirm new password" htmlFor="confirm" error={state?.fieldErrors?.confirm}>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          Save password
        </Button>
      </form>
      <form action={logoutAction} className="mt-4 text-center">
        <button className="text-sm text-muted-foreground hover:text-foreground">Sign out</button>
      </form>
    </>
  );
}
