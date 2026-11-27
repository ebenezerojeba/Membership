"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, XCircle, RotateCcw, Plus, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card, Field, Input, NativeSelect } from "@/components/ui/primitives";
import { Dialog, DialogContent } from "@/components/ui/overlays";
import { LGAS } from "@/lib/geo/reference";
import { formatDateTime } from "@/lib/utils";
import { saveLcdaAction, setLcdaStatusAction } from "./actions";

export type LcdaItem = { id: string; name: string; parentLga: string; status: string; source: string; verifiedAt: string | null };

export function LcdaTable({ items }: { items: LcdaItem[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState<Partial<LcdaItem> | null>(null);
  const router = useRouter();
  const lgaName = new Map(LGAS.map((l) => [l.name, l.displayName]));

  const setStatus = (status: string, ids = selected) =>
    start(async () => {
      const r = await setLcdaStatusAction({ ids, status });
      if (r.ok) {
        toast.success(r.message);
        setSelected([]);
        router.refresh();
      } else toast.error(r.error);
    });

  const save = (fd: FormData) =>
    start(async () => {
      const r = await saveLcdaAction({ id: edit?.id, name: fd.get("name"), parentLga: fd.get("parentLga"), source: fd.get("source") || undefined });
      if (r.ok) {
        toast.success(r.message);
        setEdit(null);
        router.refresh();
      } else toast.error(r.error);
    });

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!selected.length || pending} onClick={() => setStatus("verified")}>
          {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Verify selected ({selected.length})
        </Button>
        <Button size="sm" variant="secondary" disabled={!selected.length || pending} onClick={() => setStatus("rejected")}>
          <XCircle /> Reject
        </Button>
        <Button size="sm" variant="secondary" disabled={!selected.length || pending} onClick={() => setStatus("pending_verification")}>
          <RotateCcw /> Mark pending
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEdit({})}>
          <Plus /> Add LCDA
        </Button>
      </div>
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/60 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <th className="w-10 px-4 py-3">
                <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={selected.length === items.length && items.length > 0} onChange={(e) => setSelected(e.target.checked ? items.map((i) => i.id) : [])} aria-label="Select all" />
              </th>
              <th className="px-4 py-3">LCDA</th>
              <th className="px-4 py-3">Parent LGA</th>
              <th className="px-4 py-3">Status</th>
              <th className="hidden px-4 py-3 lg:table-cell">Source</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((i) => (
              <tr key={i.id} className="hover:bg-muted/40">
                <td className="px-4 py-2.5">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={selected.includes(i.id)} onChange={(e) => setSelected((s) => (e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id)))} aria-label={`Select ${i.name}`} />
                </td>
                <td className="px-4 py-2.5 font-medium">{i.name}</td>
                <td className="px-4 py-2.5">{lgaName.get(i.parentLga) ?? i.parentLga}</td>
                <td className="px-4 py-2.5">
                  <Badge variant={i.status === "verified" ? "success" : i.status === "rejected" ? "danger" : "warning"}>{i.status.replace("_", " ")}</Badge>
                  {i.verifiedAt && <span className="ml-2 text-xs text-muted-foreground">{formatDateTime(i.verifiedAt)}</span>}
                </td>
                <td className="hidden max-w-sm truncate px-4 py-2.5 text-xs text-muted-foreground lg:table-cell" title={i.source}>
                  {i.source}
                </td>
                <td className="px-4 py-2.5 text-right">
                  <Button size="icon" variant="ghost" onClick={() => setEdit(i)} aria-label={`Edit ${i.name}`}>
                    <Pencil />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent title={edit?.id ? "Edit LCDA" : "Add LCDA"} description="Edited or new entries return to “pending verification” and are not published until verified.">
          <form action={save} className="space-y-4">
            <Field label="LCDA name">
              <Input name="name" defaultValue={edit?.name ?? ""} required />
            </Field>
            <Field label="Parent LGA">
              <NativeSelect name="parentLga" defaultValue={edit?.parentLga ?? ""} required>
                <option value="">Select LGA</option>
                {LGAS.map((l) => (
                  <option key={l.code} value={l.name}>
                    {l.displayName}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Source / evidence" hint="e.g. Lagos State Ministry of Local Government gazette reference">
              <Input name="source" defaultValue={edit?.source ?? ""} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEdit(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />} Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
