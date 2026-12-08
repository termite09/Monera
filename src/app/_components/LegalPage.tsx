import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { SiteFooter } from "./SiteFooter";

/**
 * The shell Privacy and Terms share: a short plain summary first, jump links in
 * reading order, then the full text at a comfortable measure (16px, ~65ch).
 */
export function LegalPage({ page, title, updated, summary, sections, children }: {
  page: "privacy" | "terms";
  title: string;
  updated: string;
  /** A few plain sentences; the sections below stay the full text. */
  summary: ReactNode[];
  /** Each section's id and heading, in page order, for the jump links. */
  sections: { id: string; title: string }[];
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <main className="flex-1 px-6 pt-10 pb-20">
        <div className="max-w-[65ch] mx-auto">
          {/* Reached from the home page and the sign-in screen: home suits both
              ("/" sends a signed-in visitor on to the dashboard). */}
          <Link href="/" className="tap-area text-sm text-muted-foreground hover:text-foreground inline-block mb-10">
            ← Monera home
          </Link>

          <h1 className="text-4xl font-serif text-foreground tracking-tight mb-2">{title}</h1>
          <p className="text-sm text-muted-foreground mb-8">Last updated: {updated}</p>

          <section aria-labelledby="in-short" className="rounded-xl border border-border bg-card p-5 sm:p-6 mb-10">
            <h2 id="in-short" className="text-base font-semibold text-foreground mb-3">In short</h2>
            <ul className="flex flex-col gap-2 text-base text-foreground leading-relaxed list-disc pl-5 marker:text-muted-foreground">
              {summary.map((item, i) => <li key={i}>{item}</li>)}
            </ul>
            <p className="mt-4 text-sm text-muted-foreground">The full text below is what counts.</p>
          </section>

          {/* A long page: jump straight to a section. On phones the list folds away
              so the text starts on the first screen; wider, it's open in two
              columns that read top to bottom. Only one of the two is ever shown. */}
          <details className="group sm:hidden mb-12 rounded-xl border border-border">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 text-base font-semibold text-foreground [&::-webkit-details-marker]:hidden">
              On this page · {sections.length} sections
              <ChevronDown size={18} className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <nav aria-label="On this page" className="px-4 pb-2">
              <ol className="text-base text-muted-foreground">
                {sections.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="block py-2.5 underline underline-offset-2 hover:text-foreground">{s.title}</a>
                  </li>
                ))}
              </ol>
            </nav>
          </details>
          <nav aria-labelledby="on-this-page" className="hidden sm:block mb-12">
            <h2 id="on-this-page" className="text-sm font-semibold text-foreground mb-2">On this page</h2>
            <ol className="columns-2 gap-x-8 text-base text-muted-foreground">
              {sections.map((s) => (
                <li key={s.id} className="break-inside-avoid">
                  <a href={`#${s.id}`} className="inline-block py-1.5 underline underline-offset-2 hover:text-foreground">{s.title}</a>
                </li>
              ))}
            </ol>
          </nav>

          <div className="flex flex-col gap-10 text-base text-foreground leading-relaxed [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-balance [&_h2]:mb-3 [&_section]:scroll-mt-6">
            {children}
          </div>
        </div>
      </main>
      <SiteFooter current={page} narrow />
    </div>
  );
}

/** The contact address, kept on one line so it never splits mid-address. */
export function ContactEmail() {
  return (
    <a href="mailto:alex12-christou@hotmail.com" className="underline underline-offset-2 whitespace-nowrap">
      alex12-christou@hotmail.com
    </a>
  );
}
