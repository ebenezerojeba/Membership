import type { Metadata } from "next";
import { Container, PageHero } from "@/components/public/sections";
import { CONSTITUTION, type ConstitutionSection } from "@/lib/content/constitution";

export const metadata: Metadata = { title: "Party constitution", description: "Extracts from the constitution of the All Progressives Congress: aims and objectives, membership and party organisation." };
export const dynamic = "force-dynamic";

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii", "xiii", "xiv", "xv", "xvi"];

function Body({ s }: { s: ConstitutionSection }) {
  return (
    <>
      {s.body && <p className="mt-4">{s.body}</p>}
      {s.items && (
        <ol role="list" className="mt-4 space-y-3">
          {s.items.map((it, i) => {
            const item = typeof it === "string" ? { text: it, sub: [] } : it;
            return (
              <li key={i} className="flex gap-3">
                <span className="w-10 shrink-0 text-right font-medium text-primary">({ROMAN[i]})</span>
                <div className="min-w-0">
                  {item.text}
                  {item.sub.length > 0 && (
                    <ol role="list" className="mt-2 space-y-2">
                      {item.sub.map((t, n) => (
                        <li key={t} className="flex gap-3">
                          <span className="shrink-0 font-medium text-primary">{"abcd"[n]}.</span>
                          <span>{t}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

const Num = ({ n }: { n?: string }) => (n ? <span className="mr-2 text-primary">{n}</span> : null);

export default function ConstitutionPage() {
  return (
    <>
      <PageHero eyebrow="About" title="Party constitution" lead="Extracts on the party's aims and objectives, secretariat, membership and organisation." />
      <section className="py-14">
        <Container className="grid gap-10 lg:grid-cols-[15rem_1fr]">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">On this page</p>
            <ul className="mt-3 space-y-2 text-sm">
              {CONSTITUTION.map((s) => (
                <li key={s.id}>
                  <a className="hover:text-primary" href={`#${s.id}`}>{s.title}</a>
                  {s.children && (
                    <ul className="mt-2 space-y-2 border-l border-border pl-3 text-muted-foreground">
                      {s.children.map((c) => (
                        <li key={c.id}><a className="hover:text-primary" href={`#${c.id}`}>{c.title}</a></li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className="max-w-3xl space-y-14 leading-relaxed text-muted-foreground">
            {CONSTITUTION.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-24">
                <h2 className="font-display text-3xl font-semibold text-foreground"><Num n={s.number} />{s.title}</h2>
                <Body s={s} />
                {s.children?.map((c) => (
                  <section key={c.id} id={c.id} className="mt-8 scroll-mt-24">
                    <h3 className="font-display text-xl font-semibold text-foreground"><Num n={c.number} />{c.title}</h3>
                    <Body s={c} />
                  </section>
                ))}
              </section>
            ))}
            <p className="border-t border-border pt-6 text-sm">These are extracts. The party&apos;s full, officially published constitution prevails.</p>
          </div>
        </Container>
      </section>
    </>
  );
}
