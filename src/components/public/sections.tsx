import { cn } from "@/lib/utils";

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto max-w-7xl px-4 sm:px-6 lg:px-8", className)}>{children}</div>;
}

export function Eyebrow({ children, className, inverse }: { children: React.ReactNode; className?: string; inverse?: boolean }) {
  return (
    <p className={cn("flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em]", inverse ? "text-accent-soft" : "text-primary", className)}>
      <span className={cn("h-px w-6", inverse ? "bg-accent-soft/60" : "bg-primary/50")} />
      {children}
    </p>
  );
}

export function SectionHeading({ eyebrow, title, lead, className, align = "left" }: { eyebrow?: string; title: React.ReactNode; lead?: React.ReactNode; className?: string; align?: "left" | "center" }) {
  return (
    <div className={cn("max-w-2xl", align === "center" && "mx-auto text-center [&_p:first-child]:justify-center", className)}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 className="mt-3 font-display text-3xl font-semibold leading-[1.1] tracking-tight text-foreground sm:text-[2.6rem]">{title}</h2>
      {lead && <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground sm:text-base">{lead}</p>}
    </div>
  );
}

export function PageHero({ eyebrow, title, lead, children }: { eyebrow: string; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-border bg-primary-strong text-white">
      <div className="bg-civic-grid absolute inset-0 opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
      <Container className="relative py-16 sm:py-20">
        <Eyebrow inverse>{eyebrow}</Eyebrow>
        <h1 className="mt-4 max-w-3xl font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">{title}</h1>
        {lead && <p className="mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg">{lead}</p>}
        {children}
      </Container>
    </section>
  );
}

export function EmptyNotice({ icon, title, body }: { icon?: React.ReactNode; title: string; body: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
      {icon && <div className="mb-3 rounded-full bg-primary-soft p-3 text-primary [&_svg]:size-5">{icon}</div>}
      <h3 className="font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
