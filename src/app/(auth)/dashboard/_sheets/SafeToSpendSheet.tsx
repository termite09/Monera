import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { SafeToSpend } from "@/lib/safeToSpend";
import { SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatCurrency, formatShortDate } from "@/lib/format";
import { cn, roundMoney } from "@/lib/utils";

/**
 * Why nothing was carried over although it's on: the last pay period's figures
 * aren't complete, or the user typed the amount in themselves.
 */
export type CarryNote = "missing" | "by-hand" | null;

interface Props {
  safeInfo: SafeToSpend;
  /** The headline and what's kept apart for savings, as the Safe to spend card shows them. */
  spend: { amount: number; forSavings: number };
  /** Money in that isn't pay: part of the income, in no budget. */
  extra?: number;
  /** What the headline means: per day, or why there's nothing to spend (see safeSentence). */
  sentence?: ReactNode;
  /** The last day a statement covers. */
  statementEnds?: string | null;
  carryNote?: CarryNote;
  /** The last pay period's overspend (below zero), and whether it's taken off this one; null when there's none. */
  overspend?: { over: number; covered: boolean; onChange: (covered: boolean) => void } | null;
}

/** One line of the sum. */
function Row({ label, amount, sign }: { label: string; amount: number; sign?: "+" | "−" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono tabular-nums text-foreground">{sign && `${sign} `}{formatCurrency(amount)}</span>
    </div>
  );
}

/**
 * How Safe to spend is worked out, from the Total left the card already shows:
 * two things come off it. How that total was reached stays folded.
 */
export function SafeToSpendSheet({ safeInfo, spend, extra = 0, sentence, statementEnds, carryNote = null, overspend = null }: Props) {
  const [open, setOpen] = useState(false);
  const partsId = useId();
  const { carriedOver } = safeInfo;
  const left = roundMoney(safeInfo.safe + safeInfo.billsDue);
  return (
    <>
      <SheetHeader className="shrink-0 mb-0.5">
        <SheetTitle>Safe to spend</SheetTitle>
      </SheetHeader>
      <div className="flex-1 overflow-y-auto min-h-0 flex flex-col gap-3 text-sm">
        <div className="bg-secondary/50 rounded-xl px-4 py-3 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls={partsId}
            className="tap-area flex items-center justify-between gap-3 rounded-sm text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-1 text-foreground">
              Total left
              <ChevronDown size={14} className={cn("text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
            </span>
            <span className={cn("font-mono tabular-nums", left < 0 ? "text-destructive" : "text-foreground")}>{formatCurrency(left)}</span>
          </button>
          <div id={partsId} hidden={!open} className="border-l border-border pl-3 text-[13px]">
            <div className="flex flex-col gap-1.5">
              <Row label="Pay" amount={roundMoney(safeInfo.income - extra)} />
              {extra > 0 && <Row label="Extra" amount={extra} sign="+" />}
              {carriedOver > 0 && <Row label="Left last period" amount={carriedOver} sign="+" />}
              {carriedOver < 0 && <Row label="Over last period" amount={-carriedOver} sign="−" />}
              <Row label="Spent" amount={safeInfo.spentSoFar} sign="−" />
              {safeInfo.savedSoFar > 0 && <Row label="Saved" amount={safeInfo.savedSoFar} sign="−" />}
            </div>
            <div className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
              {overspend && (
                <p>
                  {overspend.covered && <>You covered last period&apos;s {formatCurrency(-overspend.over)}. </>}
                  <button type="button" onClick={() => overspend.onChange(!overspend.covered)} className="tap-area underline underline-offset-2 hover:text-foreground rounded-sm">
                    {overspend.covered ? "Take it off" : "I covered last period from elsewhere"}
                  </button>
                </p>
              )}
              {carryNote && (
                <p>
                  {carryNote === "missing"
                    ? "The last pay period isn't carried over, because its statement or pay is missing."
                    : "You added the last pay period's amount yourself, so it isn't carried over too. Delete your entry to carry it over instead."}
                </p>
              )}
              {statementEnds && <p>Statement up to {formatShortDate(statementEnds)}.</p>}
            </div>
          </div>
          {safeInfo.billsDue > 0 && <Row label="Bills to come" amount={safeInfo.billsDue} sign="−" />}
          {/* Kept apart, so spending the total still saves what was planned. */}
          {spend.forSavings > 0 && <Row label="Set aside to save" amount={spend.forSavings} sign="−" />}
          <div className="border-t border-border pt-2.5 flex items-center justify-between gap-3 text-base font-semibold">
            <span>Safe to spend</span>
            <span className={cn("font-mono tabular-nums", spend.amount < 0 ? "text-destructive" : "text-foreground")}>{formatCurrency(spend.amount)}</span>
          </div>
        </div>
        {sentence && <p className="px-1 text-foreground/80 text-pretty">{sentence}</p>}
      </div>
    </>
  );
}
