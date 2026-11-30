import Link from "next/link";
import { ShieldCheck, Lock, FileClock } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-primary-strong p-12 text-white lg:flex lg:flex-col">
        <div className="bg-civic-grid absolute inset-0 opacity-40" />
        <div className="absolute -bottom-32 -left-32 size-[460px] rounded-full bg-accent/25 blur-3xl" />
        <Link href="/" className="relative">
          <Logo inverse />
        </Link>
        <div className="relative mt-auto max-w-md">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-soft">Restricted system</p>
          <h1 className="mt-4 font-display text-5xl font-semibold leading-[1.05]">Membership Intelligence &amp; Management System</h1>
          <p className="mt-5 leading-relaxed text-white/70">Authorised administrators only. Opening a member&apos;s record is logged, and use of the register is governed by the Nigeria Data Protection Act 2023.</p>
          <ul className="mt-10 space-y-4 text-sm text-white/80">
            <li className="flex items-center gap-3"><Lock className="size-4 text-accent" /> Encrypted, server-validated sessions</li>
            <li className="flex items-center gap-3"><ShieldCheck className="size-4 text-accent" /> Role-based permissions on every request</li>
            <li className="flex items-center gap-3"><FileClock className="size-4 text-accent" /> Sign-ins, record views, edits and exports are logged</li>
          </ul>
        </div>
        <div className="bg-stripe-flag absolute inset-x-0 bottom-0 h-1" />
      </aside>
      <main className="flex items-center justify-center bg-paper px-5 py-12">
        <div className="w-full max-w-sm">
          <Link href="/" className="mb-10 inline-block lg:hidden">
            <Logo />
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
