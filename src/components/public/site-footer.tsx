import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="mt-24 bg-charcoal text-white/80">
      <div className="bg-stripe-flag h-1 w-full" />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
        <div>
          <Logo inverse />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/60">
            Membership Intelligence and Management System of the All Progressives Congress, Lagos State chapter.
          </p>
          <p className="mt-6 flex max-w-sm items-start gap-2 text-xs leading-relaxed text-white/50">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" />
            Individual membership records are confidential and processed in line with the Nigeria Data Protection Act 2023. Member lists are never published on this website.
          </p>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.16em] text-white/40">Explore</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link className="hover:text-white" href="/about">About APC Lagos</Link></li>
            <li><Link className="hover:text-white" href="/constitution">Party constitution</Link></li>
            <li><Link className="hover:text-white" href="/lgas">Local Government Areas</Link></li>
            <li><Link className="hover:text-white" href="/lcdas">LCDAs</Link></li>
            <li><Link className="hover:text-white" href="/news">News &amp; announcements</Link></li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-[0.16em] text-white/40">Secretariat</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link className="hover:text-white" href="/contact">Contact the secretariat</Link></li>
            <li><Link className="hover:text-white" href="/login">Administrator sign-in</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-white/40 sm:flex-row sm:justify-between sm:px-6 lg:px-8">
          <span>© {new Date().getFullYear()} All Progressives Congress, Lagos State.</span>
          <span>Statistics are computed from the party membership register.</span>
        </div>
      </div>
    </footer>
  );
}
