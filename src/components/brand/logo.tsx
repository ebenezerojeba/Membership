import { cn } from "@/lib/utils";

/**
 * Neutral placeholder emblem in the party colours. Replace with the official
 * APC Lagos logo files supplied by the secretariat (see docs/DEPLOYMENT.md).
 */
export function Emblem({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("size-9", className)} aria-hidden="true">
      <rect width="40" height="40" rx="10" fill="#0b6b3f" />
      <path d="M8 27.5h24" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8 32h24" stroke="#c8102e" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M20 7.5 30 23H10z" fill="#fff" />
      <path d="M20 13.2 25.6 21.6h-11.2z" fill="#14a058" />
    </svg>
  );
}

export function Logo({ className, inverse = false, compact = false }: { className?: string; inverse?: boolean; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Emblem />
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className={cn("text-[15px] font-extrabold tracking-[0.08em]", inverse ? "text-white" : "text-foreground")}>APC LAGOS</span>
          <span className={cn("mt-1 text-[10px] font-semibold uppercase tracking-[0.18em]", inverse ? "text-white/70" : "text-muted-foreground")}>Membership Portal</span>
        </span>
      )}
    </span>
  );
}
