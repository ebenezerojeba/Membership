"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu, ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/lgas", label: "LGAs" },
  { href: "/lcdas", label: "LCDAs" },
  { href: "/news", label: "News" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ showCheck = false }: { showCheck?: boolean }) {
  const nav = showCheck ? [...NAV, { href: "/check", label: "Check membership" }] : NAV;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  return (
    <header className="sticky top-0 z-40 border-b border-border/80 bg-paper/85 backdrop-blur-md">
      <div className="bg-stripe-flag h-1 w-full" />
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label="APC Lagos — home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {nav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                "relative rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                active(n.href) && "text-foreground after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-primary",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" className="hidden sm:inline-flex">
            <Link href="/login">
              Admin portal <ArrowUpRight />
            </Link>
          </Button>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-5" />
          </Button>
        </div>
      </div>
      <Sheet open={open} onOpenChange={setOpen} side="right" title="Menu">
        <div className="border-b border-border p-5">
          <Logo />
        </div>
        <nav className="flex flex-col p-3" aria-label="Mobile">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={cn("rounded-lg px-3 py-3 text-base font-medium", active(n.href) ? "bg-primary-soft text-primary-strong" : "text-foreground hover:bg-muted")}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto p-5">
          <Button asChild className="w-full">
            <Link href="/login" onClick={() => setOpen(false)}>
              Admin portal <ArrowUpRight />
            </Link>
          </Button>
        </div>
      </Sheet>
    </header>
  );
}
