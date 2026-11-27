"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { PencilLine, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlays";
import { Field, Input, NativeSelect, Textarea, Alert } from "@/components/ui/primitives";
import { LGAS, WARDS_BY_LGA, titleCase } from "@/lib/geo/reference";
import { updateMemberAction } from "./actions";

type Values = { firstName: string; middleName: string; lastName: string; phone: string; lga: string; ward: string; registrationDate: string; reason: string };

export function EditMemberDialog({ member, canPhone }: { member: { memberId: string; firstName: string | null; middleName: string | null; lastName: string | null; phone?: string | null; lga: string | null; ward: string | null; registrationDate: string | null; updatedAt: string }; canPhone: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const router = useRouter();
  const initial: Values = {
    firstName: member.firstName ?? "",
    middleName: member.middleName ?? "",
    lastName: member.lastName ?? "",
    phone: member.phone ?? "",
    lga: member.lga ?? "",
    ward: member.ward ?? "",
    registrationDate: member.registrationDate?.slice(0, 10) ?? "",
    reason: "",
  };
  const { register, handleSubmit, watch, setValue, setError, formState, reset } = useForm<Values>({ defaultValues: initial });
  const lga = watch("lga");

  const onSubmit = (v: Values) => {
    setServerError(null);
    const changes: Record<string, string> = {};
    for (const k of ["firstName", "middleName", "lastName", "phone", "lga", "ward", "registrationDate"] as const) {
      if (k === "phone" && !canPhone) continue;
      if (v[k] !== initial[k]) changes[k] = v[k];
    }
    if (!Object.keys(changes).length) {
      toast.info("Nothing has changed.");
      return;
    }
    if (changes.lga && !changes.ward) changes.ward = v.ward;
    start(async () => {
      const r = await updateMemberAction(member.memberId, { expectedUpdatedAt: member.updatedAt, reason: v.reason, changes });
      if (r.ok) {
        toast.success(r.message ?? "Saved");
        setOpen(false);
        router.refresh();
      } else {
        setServerError(r.error);
        for (const [k, msg] of Object.entries(r.fieldErrors ?? {})) setError(k as keyof Values, { message: msg });
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          reset(initial);
          setServerError(null);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <PencilLine /> Correct record
        </Button>
      </DialogTrigger>
      <DialogContent title="Correct member record" description="Corrections are recorded with your name and reason. The original imported values are preserved in the record history." className="max-w-2xl">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {serverError && <Alert variant="danger">{serverError}</Alert>}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="First name" error={formState.errors.firstName?.message}>
              <Input {...register("firstName", { required: "Required" })} />
            </Field>
            <Field label="Middle name" error={formState.errors.middleName?.message}>
              <Input {...register("middleName")} />
            </Field>
            <Field label="Last name" error={formState.errors.lastName?.message}>
              <Input {...register("lastName", { required: "Required" })} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {canPhone && (
              <Field label="Phone number" error={formState.errors.phone?.message} hint="Nigerian mobile, e.g. 08031234567">
                <Input {...register("phone")} inputMode="tel" className="font-mono" />
              </Field>
            )}
            <Field label="Registration date" error={formState.errors.registrationDate?.message}>
              <Input type="date" {...register("registrationDate")} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="LGA" error={formState.errors.lga?.message}>
              <NativeSelect
                {...register("lga")}
                onChange={(e) => {
                  setValue("lga", e.target.value, { shouldDirty: true });
                  setValue("ward", "", { shouldDirty: true });
                }}
              >
                <option value="">Select LGA</option>
                {LGAS.map((l) => (
                  <option key={l.code} value={l.name}>
                    {l.displayName}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Ward" error={formState.errors.ward?.message}>
              <NativeSelect {...register("ward", { required: "Select a ward" })}>
                <option value="">Select ward</option>
                {(WARDS_BY_LGA[lga] ?? []).map((w) => (
                  <option key={w.code} value={w.name}>
                    {w.code} · {titleCase(w.name)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Reason for correction" error={formState.errors.reason?.message} hint="For example: “Name spelling confirmed with member’s voter card at ward meeting”.">
            <Textarea {...register("reason", { required: "A reason is required", minLength: { value: 5, message: "At least 5 characters" } })} rows={2} />
          </Field>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} Save correction
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
