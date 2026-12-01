import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";

import { getCheckSettings } from "@/lib/services/membership-check";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  // a database problem must not take down the whole public layout
  const showCheck = await getCheckSettings().then((s) => s.enabled, () => false);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:shadow-raised">
        Skip to content
      </a>
      <SiteHeader showCheck={showCheck} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
