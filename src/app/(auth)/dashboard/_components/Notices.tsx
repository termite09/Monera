import Link from "next/link";
import { AlertCircle, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cleanDescription, formatDateRange, formatShortDate } from "@/lib/format";
import type { Transaction } from "@/types";
import { money } from "./money";
import { RevolutExportHelp } from "@/components/onboarding/RevolutExportHelp";

/** Set up but no statement yet: say what one unlocks, and how to get it, instead of zero-value cards. */
export function NoTransactionsYet() {
  return (
    <Card>
      <CardContent className="py-10 px-6 flex flex-col items-center text-center gap-4">
        <Upload size={32} className="text-muted-foreground" aria-hidden />
        <div>
          <h1 className="text-base font-semibold text-foreground">Add your first statement</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-xs">
            Then you&apos;ll see what&apos;s safe to spend until payday, how your budget is going, and where your money went.
          </p>
        </div>
        <Button asChild>
          <Link href="/upload"><Upload size={16} className="mr-1.5" aria-hidden />Add your statement</Link>
        </Button>
        <div className="self-stretch text-left border-t border-border pt-3">
          <RevolutExportHelp />
        </div>
      </CardContent>
    </Card>
  );
}

/** Part of this period is provably missing: Revolut's balance moved but no statement covers it. */
export function MissingStatementNotice({ gaps }: { gaps: { from: string; to: string }[] }) {
  return (
    <section aria-label="Missing statement" className="rounded-xl border border-border bg-card px-4 py-3 flex items-start gap-3">
      <AlertCircle size={18} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
      <p className="text-sm text-foreground/80 max-w-[65ch]">
        <span className="font-semibold text-foreground">Missing {gaps.map((g) => formatDateRange(g.from, g.to)).join(", ")}:</span>{" "}
        no statement covers those days, so this pay period&apos;s figures are incomplete.{" "}
        <Link href="/upload" className="underline underline-offset-2 hover:text-foreground">Add a statement</Link>
      </p>
    </section>
  );
}

/** In place of Safe to spend when no statement covers this period: say so and offer the fix, as a real button. */
export function NoStatementCard({ paydayLabel, latestImported, past = false }: { paydayLabel: string; latestImported: string | null; past?: boolean }) {
  return (
    <section aria-labelledby="safe-heading" className="rounded-xl border border-border bg-card p-5 md:px-6 flex flex-col gap-1.5">
      <h2 id="safe-heading" className="text-sm font-semibold text-foreground">{past ? "Left this period" : "Safe to spend"}</h2>
      <p className="font-mono tabular-nums font-medium text-3xl sm:text-4xl leading-tight text-muted-foreground" aria-hidden>—</p>
      <p className="text-base leading-relaxed text-foreground/80 max-w-[52ch]">
        {past
          ? "No statement covers this pay period, so there's nothing to add up."
          : <>Add this pay period&apos;s statement to see what&apos;s safe to spend before payday on {paydayLabel}.</>}
      </p>
      {latestImported && <p className="text-xs text-muted-foreground">Your latest statement ends {formatShortDate(latestImported)}.</p>}
      <Button asChild className="mt-2 self-start">
        <Link href="/upload"><Upload size={16} className="mr-1.5" aria-hidden />{past ? "Add a statement" : <>Add this period&apos;s statement</>}</Link>
      </Button>
    </section>
  );
}

/** "Is this your pay?" for the deposit taken to be pay, until it's confirmed. */
export function PayPrompt({ tx, replacesEntered = true, onConfirm, onDecline }: {
  tx: Transaction;
  /** The user entered their pay: this deposit is used instead of it. */
  replacesEntered?: boolean;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  return (
    <section aria-labelledby="pay-heading" className="rounded-xl border border-primary/30 bg-primary/3 px-4 py-4 md:px-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex-1 min-w-0">
        <h2 id="pay-heading" className="text-base font-semibold text-foreground">Is this your pay?</h2>
        <p className="text-sm text-foreground/80 mt-0.5">
          We found {money(tx.amount)} from {cleanDescription(tx.description)} on {formatShortDate(tx.date)}
          {replacesEntered ? <>, and we&apos;re counting it as your pay instead of the amount you entered.</> : <>. Say yes to count it as your pay and see what&apos;s safe to spend.</>}
        </p>
      </div>
      <div className="flex gap-2 shrink-0">
        <Button size="sm" onClick={onConfirm}>Yes, that&apos;s my pay</Button>
        <Button size="sm" variant="outline" onClick={onDecline}>
          No
        </Button>
      </div>
    </section>
  );
}
