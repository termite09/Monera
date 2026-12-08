import Link from "next/link";
import { GITHUB_URL } from "@/config/constants";

type Page = "home" | "privacy" | "terms";

const LINKS: { page: Page; href: string; label: string }[] = [
  { page: "home", href: "/", label: "Home" },
  { page: "privacy", href: "/privacy", label: "Privacy Policy" },
  { page: "terms", href: "/terms", label: "Terms of Service" },
];

/** The public pages' footer: who this is, and the way to each of the others. */
export function SiteFooter({ current, narrow = false }: { current: Page; narrow?: boolean }) {
  return (
    <footer className="border-t border-border/60 py-10">
      {/* The same edges as the content above: the padding sits inside the width, as in each section. */}
      <div className={`${narrow ? "max-w-[calc(65ch+3rem)]" : "max-w-5xl"} mx-auto px-6 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between`}>
        <div className="flex flex-col gap-1">
          <span className="font-serif text-xl text-foreground tracking-tight">Monera</span>
          <span className="text-sm text-muted-foreground">Your money, your Drive</span>
        </div>
        <div className="flex flex-col gap-3 sm:items-end">
          <nav aria-label="Footer">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:flex sm:flex-wrap sm:gap-x-5 sm:gap-y-2">
              {LINKS.map((l) => (
                <li key={l.page}>
                  {l.page === current ? (
                    <span aria-current="page" className="inline-flex min-h-11 items-center sm:min-h-0 text-foreground font-medium">{l.label}</span>
                  ) : (
                    <Link href={l.href} className="tap-area inline-flex min-h-11 items-center sm:min-h-0 text-muted-foreground underline underline-offset-2 hover:text-foreground">
                      {l.label}
                    </Link>
                  )}
                </li>
              ))}
              <li>
                <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="tap-area inline-flex min-h-11 items-center sm:min-h-0 text-muted-foreground underline underline-offset-2 hover:text-foreground">
                  GitHub
                </a>
              </li>
            </ul>
          </nav>
          <p className="text-sm text-muted-foreground">Free and open-source under AGPL v3.</p>
        </div>
      </div>
    </footer>
  );
}
