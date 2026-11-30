"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard,
  Users,
  Map,
  ChartNoAxesCombined,
  FileBarChart,
  UploadCloud,
  History,
  ShieldCheck,
  Newspaper,
  UserCog,
  ScrollText,
  Settings,
  LogOut,
  Menu,
  ChevronDown,
  KeyRound,
  Globe,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Sheet, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/overlays";
import { cn, initials } from "@/lib/utils";
import { ADMIN_NAV } from "./nav";
import type { Permission } from "@/lib/auth/permissions";

const ICONS: Record<string, LucideIcon> = { LayoutDashboard, Users, Map, ChartNoAxesCombined, FileBarChart, UploadCloud, History, ShieldCheck, Newspaper, UserCog, ScrollText, Settings };

type ShellUser = { name: string; email: string; roleName: string; permissions: Permission[] };

function SidebarNav({ user, onNavigate, logout }: { user: ShellUser; onNavigate?: () => void; logout: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(href + "/"));
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center border-b border-white/10 px-5">
        <Link href="/admin" onClick={onNavigate}>
          <Logo inverse />
        </Link>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Admin">
        {ADMIN_NAV.map((g) => {
          const items = g.items.filter((i) => !i.perm || user.permissions.includes(i.perm));
          if (!items.length) return null;
          return (
            <div key={g.label}>
              <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-white/35">{g.label}</p>
              <ul className="space-y-0.5">
                {items.map((i) => {
                  const Icon = ICONS[i.icon] ?? LayoutDashboard;
                  // "Data Import" (/admin/imports/new) must not light up "Import History"
                  const active = isActive(i.href, i.exact) && !(i.href === "/admin/imports" && pathname.startsWith("/admin/imports/new"));
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        onClick={onNavigate}
                        className={cn(
                          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors",
                          active ? "bg-white/[0.09] text-white" : "text-white/65 hover:bg-white/[0.05] hover:text-white",
                        )}
                      >
                        {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-accent" />}
                        <Icon className={cn("size-[18px]", active ? "text-accent" : "text-white/45 group-hover:text-white/70")} />
                        {i.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-white/10 p-3">
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium text-white/65 hover:bg-white/[0.05] hover:text-white">
          <LogOut className="size-[18px] text-white/45" /> Logout
        </button>
      </div>
    </div>
  );
}

export function AdminShell({ user, logoutAction, children }: { user: ShellUser; logoutAction: () => Promise<void>; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const logout = () => {
    void logoutAction();
  };
  return (
    <div className="min-h-screen bg-paper">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 bg-charcoal lg:block">
        <SidebarNav user={user} logout={logout} />
      </aside>
      <Sheet open={open} onOpenChange={setOpen} title="Navigation" className="bg-charcoal">
        <SidebarNav user={user} onNavigate={() => setOpen(false)} logout={logout} />
      </Sheet>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-paper/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <button className="rounded-md p-2 hover:bg-muted lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
          <div className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
            <span className="size-2 rounded-full bg-accent shadow-[0_0_0_3px_var(--accent-soft)]" />
            Confidential system — record views, edits and exports are logged
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/" target="_blank" className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:flex">
              <Globe className="size-4" /> Public site
            </Link>
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-2.5 rounded-lg py-1.5 pl-1.5 pr-2 hover:bg-muted">
                <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">{initials(user.name)}</span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-sm font-semibold">{user.name}</span>
                  <span className="block text-[11px] text-muted-foreground">{user.roleName}</span>
                </span>
                <ChevronDown className="size-4 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/admin/settings">
                    <Settings /> Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/change-password">
                    <KeyRound /> Change password
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={logout} className="text-signal">
                  <LogOut /> Logout
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
