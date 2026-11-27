"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

/** Runs a server action, shows a toast with the outcome and refreshes the page data. */
export function ActionButton({ action, children, confirm, pendingLabel, ...props }: Omit<ButtonProps, "onClick" | "action"> & { action: () => Promise<ActionResult>; confirm?: string; pendingLabel?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const r = await action();
          if (r.ok) {
            toast.success(r.message ?? "Done");
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </Button>
  );
}
