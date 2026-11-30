import Image from "next/image";
import logo from "../../../public/brand/apc-logo.png";
import { cn } from "@/lib/utils";

/** Official party emblem. To use a sharper file, replace public/brand/apc-logo.png. */
export function Emblem({ className }: { className?: string }) {
  return <Image src={logo} alt="" unoptimized loading="eager" className={cn("size-10 shrink-0 rounded-md bg-white object-contain", className)} />;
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
