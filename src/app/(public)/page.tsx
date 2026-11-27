import Link from "next/link";
import { ArrowRight, MapPinned, Users, Landmark, Newspaper, Phone, Mail, MapPin, Clock, CalendarRange } from "lucide-react";
import { Container, Eyebrow, SectionHeading, EmptyNotice } from "@/components/public/sections";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { TrendArea } from "@/components/charts/charts";
import { LagosMap } from "@/components/charts/lagos-map";
import { getPublicStats, getPublishedNews, getSiteSettings } from "@/lib/services/public";
import { LGAS } from "@/lib/geo/reference";
import { ORG_BACKGROUND, PLATFORM_PURPOSE } from "@/lib/content/org";
import { formatDate, formatNumber } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [stats, news, settings] = await Promise.all([getPublicStats(), getPublishedNews(3), getSiteSettings()]);
  const lgaLabels = Object.fromEntries(LGAS.map((l) => [l.name, l.displayName]));
  const lgaHrefs = Object.fromEntries(LGAS.map((l) => [l.name, `/lgas/${l.slug}`]));
  const values = Object.fromEntries(stats.byLga.map((l) => [l.lga, l.count]));
  const topLgas = [...stats.byLga].sort((a, b) => (b.count ?? 0) - (a.count ?? 0)).slice(0, 6);
  const maxTop = Math.max(1, ...topLgas.map((l) => l.count ?? 0));
  const contact = settings.contact;
  const hasContact = contact.address || contact.phone || contact.email;

  return (
    <>
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-primary-strong text-white">
        <div className="bg-civic-grid absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_top_right,black_20%,transparent_70%)]" />
        <div className="absolute -right-40 -top-40 size-[520px] rounded-full bg-accent/20 blur-3xl" />
        <Container className="relative grid gap-12 py-20 lg:grid-cols-[1.15fr_1fr] lg:py-28">
          <div className="animate-fade-up">
            <Eyebrow inverse>All Progressives Congress · Lagos State</Eyebrow>
            <h1 className="mt-5 font-display text-[2.75rem] font-semibold leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.25rem]">
              Lagos, organised <em className="font-normal italic text-accent-soft">ward by ward.</em>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/75">{PLATFORM_PURPOSE}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg" variant="inverse">
                <Link href="/lgas">
                  Explore the 20 LGAs <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-white/30 text-white hover:bg-white/10">
                <Link href="/about">About the chapter</Link>
              </Button>
            </div>
          </div>
          <div className="animate-fade-up self-end [animation-delay:120ms]">
            <div className="rounded-3xl border border-white/15 bg-white/[0.06] p-7 backdrop-blur-sm">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">Registered members</p>
              <p className="mt-2 font-display text-6xl font-semibold tabular sm:text-7xl">{stats.total !== null ? formatNumber(stats.total) : "—"}</p>
              <div className="mt-7 grid grid-cols-2 gap-4 border-t border-white/15 pt-6">
                <div>
                  <p className="font-display text-3xl font-semibold tabular">{stats.lgasCovered || 20}</p>
                  <p className="text-sm text-white/60">Local Government Areas</p>
                </div>
                <div>
                  <p className="font-display text-3xl font-semibold tabular">{stats.wardsCovered ? formatNumber(stats.wardsCovered) : "—"}</p>
                  <p className="text-sm text-white/60">Wards with members</p>
                </div>
              </div>
              <p className="mt-6 text-xs text-white/45">
                {stats.computedAt ? `Computed from the membership register · updated ${formatDate(stats.computedAt, { dateStyle: "medium" })}` : "Statistics will appear once the register has been imported."}
              </p>
            </div>
          </div>
        </Container>
      </section>

      {/* ── Introduction ─────────────────────────────────────────────── */}
      <section className="py-20 sm:py-24">
        <Container className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
          <SectionHeading eyebrow="Who we are" title="A progressive party, rooted in every community of Lagos." />
          <div className="space-y-5 text-[15px] leading-relaxed text-muted-foreground sm:text-base">
            {settings.about.intro ? <p className="text-foreground">{settings.about.intro}</p> : null}
            {ORG_BACKGROUND.map((p) => (
              <p key={p.slice(0, 20)}>{p}</p>
            ))}
            <Link href="/about" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              Mission, vision &amp; leadership <ArrowRight className="size-4" />
            </Link>
          </div>
        </Container>
      </section>

      {/* ── Statistics ───────────────────────────────────────────────── */}
      <section className="border-y border-border bg-card py-20 sm:py-24">
        <Container>
          <SectionHeading eyebrow="Membership statistics" title="The register at a glance" lead="Every figure below is computed directly from the membership database. Individual records are never published." />
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: Users, label: "Registered members", value: stats.total !== null ? formatNumber(stats.total) : "—" },
              { icon: Landmark, label: "LGAs represented", value: `${stats.lgasCovered || 0} / 20` },
              { icon: MapPinned, label: "Wards represented", value: stats.wardsCovered ? `${formatNumber(stats.wardsCovered)} / 245` : "—" },
              {
                icon: CalendarRange,
                label: "Registration period",
                value: stats.dateRange.min ? `${formatDate(stats.dateRange.min, { month: "short", year: "numeric" })} – ${formatDate(stats.dateRange.max, { month: "short", year: "numeric" })}` : "—",
              },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-border bg-paper p-6">
                <s.icon className="size-5 text-primary" />
                <p className="mt-5 font-display text-3xl font-semibold tabular text-foreground">{s.value}</p>
                <p className="mt-1 text-sm text-muted-foreground">{s.label}</p>
              </div>
            ))}
          </div>
          {stats.byMonth && stats.byMonth.length > 1 && (
            <Card className="mt-6 p-6">
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="font-semibold">Registrations by month</h3>
                <span className="text-xs text-muted-foreground">Members registered per calendar month</span>
              </div>
              <TrendArea data={stats.byMonth} xKey="month" yKey="count" labelFormat="month" />
            </Card>
          )}
        </Container>
      </section>

      {/* ── Geographic coverage ─────────────────────────────────────── */}
      <section className="py-20 sm:py-24">
        <Container className="grid items-start gap-12 lg:grid-cols-[1.35fr_1fr]">
          <div>
            <SectionHeading eyebrow="Geographic coverage" title="Present in all 20 Local Government Areas" lead="Select an area on the map to see its wards and membership." />
            <Card className="mt-8 p-4 sm:p-6">
              <LagosMap values={values} labels={lgaLabels} hrefs={lgaHrefs} />
            </Card>
          </div>
          <div className="lg:pt-24">
            <div className="flex items-baseline justify-between">
              <h3 className="font-semibold">Largest LGAs by membership</h3>
              <Link href="/lgas" className="text-sm font-semibold text-primary hover:underline">
                All LGAs
              </Link>
            </div>
            <ul className="mt-5 space-y-3">
              {topLgas.map((l, i) => {
                const ref = LGAS.find((x) => x.name === l.lga);
                return (
                  <li key={l.lga}>
                    <Link href={`/lgas/${ref?.slug ?? ""}`} className="group block rounded-xl border border-border bg-card p-4 transition-shadow hover:shadow-raised">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-3">
                          <span className="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                          <span className="font-semibold group-hover:text-primary">{ref?.displayName ?? l.lga}</span>
                        </span>
                        <span className="font-mono text-sm font-semibold tabular">{l.count !== null ? formatNumber(l.count) : `${l.wards} wards`}</span>
                      </div>
                      {l.count !== null && (
                        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary" style={{ width: `${((l.count ?? 0) / maxTop) * 100}%` }} />
                        </div>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </Container>
      </section>

      {/* ── News ─────────────────────────────────────────────────────── */}
      <section className="border-t border-border bg-muted/50 py-20 sm:py-24">
        <Container>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHeading eyebrow="News & announcements" title="From the secretariat" />
            <Button asChild variant="secondary">
              <Link href="/news">
                All announcements <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="mt-10">
            {news.length ? (
              <div className="grid gap-5 md:grid-cols-3">
                {news.map((n) => (
                  <Link key={n.id} href={`/news/${n.slug}`} className="group flex flex-col rounded-2xl border border-border bg-card p-6 transition-shadow hover:shadow-raised">
                    <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">{n.category}</span>
                    <h3 className="mt-3 font-display text-xl font-semibold leading-snug group-hover:text-primary">{n.title}</h3>
                    <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{n.excerpt}</p>
                    <span className="mt-auto pt-6 text-xs text-muted-foreground">{formatDate(n.publishedAt, { dateStyle: "long" })}</span>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyNotice icon={<Newspaper />} title="No announcements yet" body="Official news and announcements from the APC Lagos secretariat will be published here." />
            )}
          </div>
        </Container>
      </section>

      {/* ── Contact ──────────────────────────────────────────────────── */}
      <section className="py-20 sm:py-24">
        <Container>
          <div className="grid gap-10 overflow-hidden rounded-3xl bg-charcoal p-8 text-white sm:p-12 lg:grid-cols-[1fr_1.2fr]">
            <div>
              <Eyebrow inverse>Contact</Eyebrow>
              <h2 className="mt-3 font-display text-3xl font-semibold sm:text-4xl">Reach the state secretariat</h2>
              <p className="mt-4 text-white/65">For membership enquiries, record corrections and official correspondence.</p>
            </div>
            {hasContact ? (
              <dl className="grid gap-5 sm:grid-cols-2">
                {contact.address && <ContactItem icon={<MapPin />} label="Address" value={contact.address} />}
                {contact.phone && <ContactItem icon={<Phone />} label="Telephone" value={contact.phone} />}
                {contact.email && <ContactItem icon={<Mail />} label="Email" value={contact.email} />}
                {contact.hours && <ContactItem icon={<Clock />} label="Office hours" value={contact.hours} />}
              </dl>
            ) : (
              <p className="self-center text-white/60">Official contact details will be published here by the secretariat.</p>
            )}
          </div>
        </Container>
      </section>
    </>
  );
}

function ContactItem({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-accent [&_svg]:size-5">{icon}</span>
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wider text-white/45">{label}</dt>
        <dd className="mt-1 whitespace-pre-line text-white/90">{value}</dd>
      </div>
    </div>
  );
}
