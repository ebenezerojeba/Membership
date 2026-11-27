"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-border bg-card p-8 text-center shadow-card">
      <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-signal-soft text-signal">
        <AlertTriangle className="size-6" />
      </span>
      <h1 className="mt-4 font-display text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted-foreground">The page could not be loaded. If the problem continues, contact a system administrator{error.digest ? ` and quote reference ${error.digest}` : ""}.</p>
      <Button onClick={reset} className="mt-6">
        <RotateCcw /> Try again
      </Button>
    </div>
  );
}
