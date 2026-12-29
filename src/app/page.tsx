import Link from "next/link";
import Image from "next/image";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { Check, Folder, X } from "lucide-react";
import { GITHUB_URL } from "@/config/constants";
import { Button } from "@/components/ui/button";
import { SiteFooter } from "./_components/SiteFooter";
import { LogoMark } from "@/components/LogoMark";


// Single source of truth for the FAQ — rendered on the page AND emitted as
// FAQPage JSON-LD below, so the two can never drift apart.
const FAQ = [
  {
    q: "Is my data really private?",
    a: "Yes. Monera has no database: your data goes straight from your browser to your own Google Drive and never passes through Monera.",
  },
  {
    q: "Does it only work with Revolut?",
    a: "Today, yes. More banks are on the roadmap.",
  },
  {
    q: "Is it free?",
    a: "Yes. Monera never sees your data, so it can't make money from it. What's free today stays free.",
  },
  {
    q: "Can I save for something specific?",
    a: "Yes. Make a goal, like a wedding or a holiday, with a target if you want one. Add your savings transfers to it, or every transfer to one vault at once, and see it grow from one pay period to the next.",
  },
  {
    q: "Why does it need Google Drive access?",
    a: "To save your folder there. Monera can only see the files it creates, not the rest of your Drive.",
  },
  {
    q: "Is it open-source?",
    a: "Yes, under AGPL v3. Anyone can read the code.",
  },
];

// One pay period, walked through (example dates, the same as the hero's).
const MONTH = [
  { when: "24 May · payday", title: "A new period starts", body: "Your pay sets the budget: Needs, Wants and Savings for the month ahead." },
  { when: "1 Jun · rent day", title: "Bills are set aside", body: "Add rent or bills you pay from another bank, and they count too. Bills still to come are held back." },
  { when: "10 Jun · statement", title: "Drop in a statement", body: "Export a CSV or Excel file from Revolut. Overlapping exports are fine: every payment counts once." },
  { when: "15 Jun · today", title: "You know what's safe", body: "Each statement updates what's left until payday, and about how much you can spend a day." },
];

// The landing's dashboard picture: the part of the capture below the hero's own
// figures (Budget progress, Upcoming bills, Spending by day), with no sidebar.
// Crop boxes in the source image's pixels.
const DESKTOP_SHOT = { w: 2528, h: 2000, crop: { x: 472, y: 586, w: 2002, h: 1304 } };
const MOBILE_SHOT = { w: 780, h: 1688, crop: { x: 0, y: 800, w: 780, h: 530 } };

/**
 * Shows one region of a screenshot, scaled to the container's width: the light
 * capture on a light page, the dark one on a dark page (only the shown one loads).
 */
function CroppedShot({ src, darkSrc, alt, shot, className }: { src: string; darkSrc: string; alt: string; shot: typeof DESKTOP_SHOT; className?: string }) {
  const { w, h, crop } = shot;
  const place = { width: `${(w / crop.w) * 100}%`, height: "auto", left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%` };
  return (
    <div className={`relative overflow-hidden rounded-xl border border-border bg-background ${className ?? ""}`} style={{ aspectRatio: `${crop.w} / ${crop.h}` }}>
      <Image src={src} alt={alt} width={w} height={h} sizes="(min-width: 1024px) 1300px, 125vw" className="absolute max-w-none dark:hidden" style={place} />
      <Image src={darkSrc} alt={alt} width={w} height={h} sizes="(min-width: 1024px) 1300px, 125vw" className="absolute max-w-none hidden dark:block" style={place} />
    </div>
  );
}

/** The home page's own address; every other page sets its own. */
export const metadata = { alternates: { canonical: "/" } };

// Comparison cells: `true` → check, `false` → dim cross, string → text.
const COMPARISON: { feature: string; monera: boolean | string; emma: boolean | string; snoop: boolean | string; revolut: boolean | string }[] = [
  { feature: "Where your data lives", monera: "Your Google Drive", emma: "Emma's servers", snoop: "Snoop's servers", revolut: "Revolut's servers" },
  { feature: "No bank login needed", monera: true, emma: false, snoop: false, revolut: "It's your bank" },
  // The honest trade-off of no bank login.
  { feature: "Updates on its own", monera: "You add a statement", emma: true, snoop: true, revolut: true },
  { feature: "Price", monera: "Free", emma: "Free + paid", snoop: "Free + paid", revolut: "Free" },
  { feature: "Open-source", monera: true, emma: false, snoop: false, revolut: false },
];

/**
 * An example pay period, as the dashboard's Safe to spend card shows it.
 * Example figures only: the demo account's (tests/screenshots/demo.ts), which
 * a test compares with what the app shows for it.
 */
function PaydayCard() {
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="sr-only">An example of what Monera shows</figcaption>
      <div className="bg-card border border-border rounded-xl p-6 sm:p-8 flex flex-col gap-2">
        <span className="text-sm font-semibold text-foreground">Safe to spend</span>
        <span className="font-mono text-5xl sm:text-6xl font-medium text-foreground tracking-tight leading-none">€712.13</span>
        <span className="text-base text-muted-foreground text-pretty">
          About <span className="font-mono font-semibold text-foreground">€79.12</span>{" "}a day for the next 9 days, until payday on 24&nbsp;June.{" "}
          <span className="font-mono font-semibold text-foreground">€270.00</span> kept for savings.
        </span>
        <span className="mt-2 text-sm text-muted-foreground">Statement up to 14 Jun</span>
      </div>
      <div className="grid grid-cols-3 gap-3" aria-hidden>
        {[["Income", "+€2,100.00"], ["Spent", "€838.87"], ["Saved", "€150.00"]].map(([label, value]) => (
          <div key={label} className="bg-card border border-border rounded-lg px-3 sm:px-4 py-3 flex flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span className="font-mono text-base sm:text-lg font-medium text-foreground whitespace-nowrap tabular-nums">{value}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

function Cell({ value, ours = false }: { value: boolean | string; ours?: boolean }) {
  if (value === true) return <Check size={18} strokeWidth={ours ? 2.5 : 2} className={`mx-auto ${ours ? "text-primary" : "text-muted-foreground"}`} role="img" aria-label="Yes" />;
  if (value === false) return <X size={18} className="text-muted-foreground/70 mx-auto" role="img" aria-label="No" />;
  return <span className={ours ? "text-sm font-medium text-foreground" : "text-sm text-muted-foreground"}>{value}</span>;
}

const softwareLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Monera",
  applicationCategory: "FinanceApplication",
  operatingSystem: "Web",
  url: "https://mymonera.com",
  description:
    "See what's safe to spend until payday from your Revolut statement. Free, open-source, no bank login; your data stays in your own Google Drive.",
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
};

const faqLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
};

export default async function Home() {
  const session = await auth();
  // A misconfigured auth (e.g. an untrusted host) returns an error object, not
  // null, so only a real signed-in user counts.
  if (session?.user) redirect("/dashboard");

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Nav */}
      <header className="px-6 py-5 flex items-center justify-between max-w-5xl mx-auto w-full">
        <span className="flex items-center gap-2 font-serif text-2xl text-foreground tracking-tight">
          <LogoMark size={30} />
          Monera
        </span>
        <nav aria-label="Main" className="flex items-center gap-4">
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors hidden sm:inline-flex items-center gap-1.5"
          >
            Open-source
          </a>
          <Link
            href="/login"
            className="inline-flex items-center min-h-11 text-sm font-medium bg-primary text-primary-foreground px-4 rounded-lg hover:bg-primary/90 transition-colors"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main className="flex-1 w-full">
        {/* Hero: the one thing only Monera shows, a pay period from payday to payday. */}
        <section className="px-6 pt-10 pb-8 max-w-5xl mx-auto w-full grid gap-8 lg:gap-12 lg:grid-cols-[5fr_6fr] lg:items-center lg:pt-16">
          <div className="flex flex-col gap-6">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif text-foreground tracking-tight leading-[1.05] text-balance">
              Know what&apos;s safe to spend until payday.
            </h1>
            <p className="text-lg text-muted-foreground leading-relaxed max-w-[44ch]">
              Add your Revolut statement and see what&apos;s left until your next payday, after the bills still to
              come. Everything stays in your own Google Drive.
            </p>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-1">
              <Button asChild size="lg">
                <Link href="/login">See what&apos;s safe to spend</Link>
              </Button>
              <a href="#how-it-works" className="tap-area text-base text-primary underline underline-offset-4 hover:text-foreground">
                See how it works
              </a>
            </div>
            <p className="text-sm text-muted-foreground max-w-[48ch] text-balance">
              Sign in with Google. Free and open-source, no bank login.
            </p>
          </div>
          <PaydayCard />
        </section>

        {/* How it works */}
        <section id="how-it-works" className="px-6 py-16 max-w-5xl mx-auto w-full scroll-mt-6">
          <h2 className="text-3xl font-serif text-foreground text-balance">One month, payday to payday</h2>
          <p className="mt-3 mb-8 text-base text-muted-foreground leading-relaxed max-w-[60ch]">
            Your bank app shows what you&apos;ve spent. Monera shows what&apos;s left to spend before payday.
          </p>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {MONTH.map((m, i) => (
              <li key={m.title} className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2.5 text-sm text-muted-foreground">
                  <span className="grid place-items-center size-7 shrink-0 rounded-full bg-primary text-primary-foreground text-sm font-semibold" aria-hidden>{i + 1}</span>
                  {m.when}
                </span>
                <p className="text-base font-semibold text-foreground">{m.title}</p>
                <p className="text-sm text-muted-foreground leading-relaxed max-w-[38ch]">{m.body}</p>
              </li>
            ))}
          </ol>
          {/* Only the cards below the hero's figures, cropped from the captures. */}
          <CroppedShot
            src="/screenshot-dashboard-mobile.png"
            darkSrc="/screenshot-dashboard-mobile-dark.png"
            alt="Monera on a phone: budget progress for Needs, Wants and Savings, with a car insurance bill due before payday"
            shot={MOBILE_SHOT}
            className="mt-10 sm:hidden"
          />
          <CroppedShot
            src="/screenshot-dashboard.png"
            darkSrc="/screenshot-dashboard-dark.png"
            alt="Monera dashboard: budget progress for Needs, Wants and Savings, a car insurance bill due before payday, and spending by day of the week, with Saturdays the busiest"
            shot={DESKTOP_SHOT}
            className="mt-10 hidden sm:block"
          />
        </section>

        {/* Privacy / open-source band */}
        <section className="px-6 py-16 bg-card/40 border-y border-border/60">
          <div className="max-w-[61rem] mx-auto grid gap-10 lg:grid-cols-[3fr_2fr] lg:items-center">
          <div className="flex flex-col gap-4">
            <h2 className="text-3xl font-serif text-foreground text-balance">
              Your money is nobody&apos;s business but yours.
            </h2>
            <p className="text-base text-muted-foreground leading-relaxed max-w-[60ch]">
              Monera has no database. Everything is saved in a folder in your own Google Drive, straight from your
              browser, and Monera can&apos;t see anything else there. It&apos;s open-source, so you don&apos;t have to take
              our word for it.
            </p>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="tap-area self-start text-sm text-foreground underline underline-offset-2 hover:text-primary">
              Read the code
            </a>
          </div>
          {/* What Monera writes, named as it appears in Drive. */}
          <figure className="rounded-xl border border-border bg-card p-5">
            <figcaption className="text-sm text-muted-foreground mb-3">Everything Monera saves, in your Google Drive</figcaption>
            <ul className="flex flex-col gap-3 text-sm">
              <li className="flex items-center gap-2 font-medium text-foreground">
                <Folder size={16} className="shrink-0" aria-hidden /> Monera
              </li>
              <li className="ml-6 flex flex-col gap-0.5">
                <span className="flex items-center gap-2 text-foreground"><Folder size={16} className="shrink-0" aria-hidden /> revolut-exports</span>
                <span className="ml-6 text-muted-foreground">Your statements, as you exported them</span>
              </li>
              <li className="ml-6 flex flex-col gap-0.5">
                <span className="flex items-center gap-2 text-foreground"><Folder size={16} className="shrink-0" aria-hidden /> app-data</span>
                <span className="ml-6 text-muted-foreground">Your settings and edits, as plain files you can open</span>
              </li>
            </ul>
          </figure>
          </div>
        </section>

        {/* Comparison */}
        <section className="px-6 py-16 max-w-5xl mx-auto w-full">
          <h2 id="compare-heading" className="text-3xl font-serif text-foreground mb-10 text-balance">How Monera compares</h2>
          <p className="sm:hidden text-xs text-muted-foreground -mt-6 mb-4">Swipe sideways to see every app.</p>
          {/* On phones the table swipes sideways under its sticky feature column. */}
          {/* Focusable, so the arrow keys can scroll it where it doesn't fit. */}
          <div role="region" aria-labelledby="compare-heading" tabIndex={0} className="overflow-x-auto -mx-6 pr-6 sm:mx-0 sm:pr-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <table className="w-full min-w-[34rem] border-collapse text-sm">
              <caption className="sr-only">Monera compared with Emma, Snoop and Revolut&apos;s built-in budgeting</caption>
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="sticky left-0 z-10 bg-background text-left font-normal text-muted-foreground py-3 pl-6 pr-3 sm:pl-0 w-34 sm:w-40"><span className="sr-only">Feature</span></th>
                  <th scope="col" className="text-center py-3 px-3 bg-primary/6">
                    <span className="inline-block rounded-full bg-primary text-primary-foreground text-sm font-semibold px-3 py-1">Monera</span>
                  </th>
                  <th scope="col" className="text-center font-normal text-muted-foreground py-3 px-3">Emma</th>
                  <th scope="col" className="text-center font-normal text-muted-foreground py-3 px-3">Snoop</th>
                  <th scope="col" className="text-center font-normal text-muted-foreground py-3 px-3">Revolut&apos;s budgeting</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="border-b border-border/60">
                    <th scope="row" className="sticky left-0 z-10 bg-background py-3 pl-6 pr-3 sm:pl-0 text-left font-normal text-foreground text-xs sm:text-sm">{row.feature}</th>
                    <td className="py-3 px-3 text-center bg-primary/6"><Cell value={row.monera} ours /></td>
                    <td className="py-3 px-3 text-center"><Cell value={row.emma} /></td>
                    <td className="py-3 px-3 text-center"><Cell value={row.snoop} /></td>
                    <td className="py-3 px-3 text-center"><Cell value={row.revolut} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-xs text-muted-foreground max-w-[60ch]">
            YNAB, Monarch and Copilot are good apps, but paid and built mainly for US users. Checked December 2026.
          </p>
        </section>

        {/* FAQ: questions and answers side by side on wide screens */}
        <section className="px-6 py-16 bg-card/40 border-y border-border/60">
          <div className="max-w-[61rem] mx-auto w-full grid gap-8 lg:grid-cols-[1fr_2fr]">
            <h2 className="text-3xl font-serif text-foreground">Questions</h2>
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-[2fr_3fr]">
              {FAQ.map((f) => (
                <div key={f.q} className="contents">
                  <dt className="text-base font-semibold text-foreground">{f.q}</dt>
                  <dd className="text-sm text-muted-foreground leading-relaxed -mt-3 sm:mt-0">{f.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Close */}
        <section className="px-6 py-24 max-w-2xl mx-auto w-full flex flex-col items-center gap-5 text-center">
          <h2 className="text-4xl sm:text-5xl font-serif text-foreground tracking-tight leading-tight text-balance">
            Start from your last payday.
          </h2>
          <p className="text-lg text-muted-foreground leading-relaxed max-w-[46ch] text-pretty">
            Export one Revolut statement and see what&apos;s safe to spend before the next one.
          </p>
          <Button asChild size="lg" className="mt-2">
            <Link href="/login">See what&apos;s safe to spend</Link>
          </Button>
          <p className="text-sm text-muted-foreground text-balance">
            Sign in with Google. Free and open-source, no bank login.
          </p>
        </section>
      </main>

      <SiteFooter current="home" />

      {/* Structured data */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }} />
    </div>
  );
}
