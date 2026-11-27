import type { Metadata } from "next";
import { MapPin, Phone, Mail, Clock, ShieldCheck } from "lucide-react";
import { Container, PageHero, EmptyNotice } from "@/components/public/sections";
import { getSiteSettings } from "@/lib/services/public";

export const metadata: Metadata = { title: "Contact" };
export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const { contact } = await getSiteSettings();
  const items = [
    { icon: MapPin, label: "Secretariat address", value: contact.address },
    { icon: Phone, label: "Telephone", value: contact.phone, href: contact.phone ? `tel:${contact.phone.replace(/[^\d+]/g, "")}` : undefined },
    { icon: Mail, label: "Email", value: contact.email, href: contact.email ? `mailto:${contact.email}` : undefined },
    { icon: Clock, label: "Office hours", value: contact.hours },
  ].filter((i) => i.value);
  return (
    <>
      <PageHero eyebrow="Contact" title="Contact the state secretariat" lead="For membership enquiries, corrections to your record and official correspondence." />
      <section className="py-14">
        <Container className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          {items.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {items.map((i) => (
                <div key={i.label} className="rounded-2xl border border-border bg-card p-6">
                  <i.icon className="size-5 text-primary" />
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{i.label}</p>
                  {i.href ? (
                    <a href={i.href} className="mt-1 block whitespace-pre-line font-medium text-foreground hover:text-primary">
                      {i.value}
                    </a>
                  ) : (
                    <p className="mt-1 whitespace-pre-line font-medium text-foreground">{i.value}</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyNotice icon={<Phone />} title="Contact details coming soon" body="Official contact details for the APC Lagos secretariat will be published here." />
          )}
          <aside className="rounded-2xl bg-primary-soft p-7 text-primary-strong">
            <ShieldCheck className="size-6" />
            <h2 className="mt-4 font-display text-xl font-semibold">Your membership data</h2>
            <p className="mt-3 text-sm leading-relaxed">
              Membership records are confidential. To confirm or correct your record, contact your ward or LGA secretariat in person or through the official channels above. The party will never ask for your details through unofficial websites or social-media messages.
            </p>
          </aside>
        </Container>
      </section>
    </>
  );
}
