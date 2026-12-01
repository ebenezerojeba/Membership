import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container, PageHero } from "@/components/public/sections";
import { getCheckSettings, issueToken } from "@/lib/services/membership-check";
import { turnstileConfig } from "@/lib/security/turnstile";
import { CheckForm } from "./check-form";

export const metadata: Metadata = { title: "Check your membership", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CheckPage() {
  const settings = await getCheckSettings();
  if (!settings.enabled) notFound();
  return (
    <>
      <PageHero eyebrow="Members" title="Check your membership" lead="Confirm that you are on the register using your name and the phone number you registered with." />
      <section className="py-14">
        <Container className="max-w-2xl">
          <CheckForm token={issueToken()} siteKey={turnstileConfig().siteKey} notice={settings.notice} />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            No phone number on your record, or it has changed? Your ward secretariat can confirm your membership in person.
          </p>
        </Container>
      </section>
    </>
  );
}
