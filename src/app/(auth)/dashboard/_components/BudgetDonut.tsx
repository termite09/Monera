"use client";

import { useRouter } from "next/navigation";
import { formatCurrency, getDisplayCurrency } from "@/lib/format";
import { getCategoryColor } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { InfoIcon } from "@/components/ui/InfoIcon";
import type { Category } from "@/types";

interface BudgetDonutProps {
  category: Extract<Category, "Needs" | "Wants" | "Savings">;
  spent: number;
  allocated: number;
  info?: string;
  /** No statement covers this period, or it hasn't started: show the budget, not "left". */
  expected?: boolean;
  /** The period hasn't started yet (with expected). */
  upcoming?: boolean;
  /** The period has ended: a Savings target not reached is "short", not still "to target". */
  past?: boolean;
  /** Bills (or savings transfers) in this category still to come before payday. */
  due?: number;
  /** When what's still due falls, e.g. "11 Dec" or "by 15 Dec", for the line under the ring. */
  dueWhen?: string;
  /** Past months are carried over: Needs shows all that was spent, and a budget past overspending used up is over, not unset. */
  carrying?: boolean;
  onClick?: () => void;
  /** What tapping opens, for screen readers. */
  action?: string;
  /** The longest centre figure of the circles shown together, so all three use one size. */
  sizeFor?: string;
}

function centerAmount(n: number): string {
  if (n >= 10000) return `${getDisplayCurrency()}${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return formatCurrency(n);
}

export function amountFontSize(s: string): string {
  if (s.length <= 6) return "text-base sm:text-lg";
  if (s.length <= 8) return "text-sm sm:text-base";
  return "text-xs sm:text-sm";
}

/**
 * A dash pattern drawing `length` of the ring as short ticks, then nothing for
 * the rest of the circumference `c` (SVG can't limit a repeating pattern).
 */
function ticksDasharray(length: number, c: number): string {
  const TICK = 2.5;
  const GAP = 2.5;
  if (length <= 0) return `0 ${c}`;
  const parts: number[] = [];
  for (let left = length; left > 0; ) {
    parts.push(Math.min(TICK, left));
    left -= TICK;
    if (left <= 0) break;
    parts.push(Math.min(GAP, left));
    left -= GAP;
  }
  // Ends on a gap that runs round the rest of the circle.
  if (parts.length % 2 === 1) parts.push(c);
  else parts[parts.length - 1] += c;
  return parts.join(" ");
}

// Internal SVG coordinate space; the <svg> scales to its container via viewBox.
const VB = 116;
const STROKE = 13;

/**
 * What a circle's centre says. "Left" means left after the bills already
 * committed this period, counted as Safe to spend counts them. Needs left +
 * Wants left equals Safe to spend only when the budget split adds up to 100 %
 * and neither circle is over its budget (an over-budget circle shows how much
 * over, not a negative "left", while Safe to spend nets it off). The Savings
 * circle's "to save" is what Safe to spend keeps apart for savings. A savings
 * transfer still due counts like a bill.
 */
export function donutCenter({ category, spent, allocated, expected = false, past = false, due = 0, carrying = false }: Pick<BudgetDonutProps, "category" | "spent" | "allocated" | "expected" | "past" | "due" | "carrying">) {
  const isSavings = category === "Savings";
  const committed = spent + due;
  // While carrying over, past overspending can use up the whole budget and more.
  const unset = allocated <= 0 && !(carrying && category === "Wants");
  // Spending budgets go red over the limit. Savings is a target, so going past
  // it is good news, never a warning.
  const status: "over" | "met" | null =
    unset || expected ? null
    // Met only once the money has actually moved, not when a transfer is just scheduled.
    : isSavings ? (spent >= allocated ? "met" : null)
    : committed > allocated ? "over"
    : null;
  const overOnlyFromBills = status === "over" && spent <= allocated;
  const remaining = Math.max(0, allocated - committed);
  // Savings not reached yet, but transfers still due before payday make up the rest.
  const covered = isSavings && status === null && allocated > 0 && !expected && !past && due > 0 && remaining === 0;
  const allSpent = carrying && category === "Needs" && !unset;
  const display = covered ? "Covered"
    : allSpent ? centerAmount(spent)
    : !unset
    ? centerAmount(expected ? allocated : status === "over" ? committed - allocated : status === "met" ? spent : remaining)
    : "—";
  const caption = unset || covered ? null
    : allSpent ? "spent"
    : expected ? "budget"
    : status === "over" ? (overOnlyFromBills ? "over after bills" : "over budget")
    : isSavings ? (status === "met" ? "saved" : past ? "short" : "to save")
    : "left";
  return { committed, status, overOnlyFromBills, remaining, covered, display, caption, unset, allSpent };
}

export function BudgetDonut({ category, spent, allocated, info, expected = false, upcoming = false, past = false, due = 0, dueWhen, carrying = false, onClick, action = "Show transactions", sizeFor }: BudgetDonutProps) {
  const router = useRouter();
  const isSavings = category === "Savings";
  const { committed, status, remaining, covered, display, caption, unset, allSpent } = donutCenter({ category, spent, allocated, expected, past, due, carrying });
  // The swatch always keeps the category's colour, so it matches the legend
  // everywhere else; only the overflow arc and the centre figure turn red.
  const color = getCategoryColor(category);
  // Nothing left of the budget at all: a full red lap.
  const ratio = allocated > 0 ? committed / allocated : status === "over" ? 2 : 0;
  const pct = Math.min(ratio, 1);

  const r = (VB - STROKE) / 2;
  const c = 2 * Math.PI * r;
  // Two marks: money already spent is a solid arc; bills still due continue it as
  // ticks (scheduled, not spent), so a ring that's mostly rent-to-come doesn't
  // look like overspending.
  const dash = pct * c;
  const spentDash = Math.min(allocated > 0 ? spent / allocated : 0, 1) * c;
  // Bills (and savings transfers) show as ticks whenever some of the ring is
  // theirs — over budget too, where they're what tipped it over, not money
  // already gone. A small amount due still gets a few visible ticks.
  const dueLength = due > 0 && !expected && spentDash < c
    ? Math.min(Math.max(dash - spentDash, 0.04 * c), c - spentDash)
    : 0;
  const showsDue = dueLength > 0.005 * c;
  const dueTicks = ticksDasharray(dueLength, c);
  // Over budget, the full ring is the budget used up, and a red arc laps over it
  // from the top for the amount over (up to one more lap), so 5% over and 50%
  // over look different.
  const overDash = status === "over" ? Math.min(ratio - 1, 1) * c : 0;
  const arcProps = {
    cx: VB / 2, cy: VB / 2, r, fill: "none", strokeWidth: STROKE, strokeLinecap: "round" as const,
    transform: `rotate(-90 ${VB / 2} ${VB / 2})`,
    className: "motion-safe:transition-[stroke-dasharray] motion-safe:duration-500 motion-safe:ease-out",
  };

  const spoken = (unset
    ? `${category}: no budget set`
    : expected
      ? `${category}: ${formatCurrency(allocated)} budget${upcoming ? "" : ", no statement yet"}`
    : allSpent
      ? `${category}: ${formatCurrency(spent)} spent of ${formatCurrency(allocated)} since the month picked`
    : status === "over" && allocated <= 0
      ? `${category}: ${formatCurrency(committed - allocated)} over, counting past months`
    : status === "over"
      ? `${category}: ${formatCurrency(committed - allocated)} over a ${formatCurrency(allocated)} budget`
      : isSavings
        ? `${category}: ${formatCurrency(spent)} saved of a ${formatCurrency(allocated)} target${remaining > 0 ? `, ${formatCurrency(remaining)} ${past ? "short" : "still to save"}` : ""}`
        : `${category}: ${formatCurrency(remaining)} left of ${formatCurrency(allocated)}`
  ) + (expected || due <= 0 ? "" : isSavings ? `, ${formatCurrency(due)} more due` : `, after ${formatCurrency(due)} in bills due`);

  const infoText = allocated === 0 && info
    ? `${info} Go to Settings → Basics to set your budget split.`
    : info;

  return (
    <div className="flex flex-col items-center gap-2 min-w-0">
      <div className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-sm shrink-0" style={{ background: color }} aria-hidden />
        <p className="text-sm font-semibold text-foreground">{category}</p>
        {allocated === 0 && infoText && (
          <InfoIcon content={infoText} side="top" onClick={() => router.push("/settings?tab=basics")} />
        )}
      </div>

      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        aria-label={onClick ? `${spoken}. ${action}` : spoken}
        className="relative w-full max-w-45 aspect-square rounded-full cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
      >
        <svg viewBox={`0 0 ${VB} ${VB}`} className="w-full h-full block" aria-hidden>
          <circle cx={VB / 2} cy={VB / 2} r={r} fill="none" stroke="var(--secondary)" strokeWidth={STROKE} />
          {!expected && allocated > 0 && pct > 0.005 && (
            showsDue ? (
              <>
                <circle {...arcProps} strokeLinecap="butt" stroke={color} strokeOpacity={0.75} strokeDasharray={dueTicks} strokeDashoffset={-spentDash} />
                {spentDash > 0.005 * c && <circle {...arcProps} stroke={color} strokeDasharray={`${spentDash} ${c - spentDash}`} />}
              </>
            ) : (
              <circle {...arcProps} stroke={color} strokeDasharray={`${dash} ${c - dash}`} />
            )
          )}
          {overDash > 0.005 * c && (
            <>
              {/* A thin card-coloured edge keeps the red lap apart from the ring under it. */}
              <circle {...arcProps} stroke="var(--card)" strokeWidth={STROKE + 3} strokeDasharray={`${overDash} ${c - overDash}`} />
              <circle {...arcProps} stroke="var(--destructive)" strokeDasharray={`${overDash} ${c - overDash}`} />
            </>
          )}
        </svg>

        <span className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1" aria-hidden>
          <span className={cn(
            "font-medium leading-none text-center",
            covered ? "font-sans" : "font-mono tabular-nums",
            amountFontSize(sizeFor ?? display),
            status === "over" && !allSpent ? "text-destructive" : allocated > 0 ? "text-foreground" : "text-muted-foreground"
          )}>
            {display}
          </span>
          {caption && <span className="text-xs text-muted-foreground leading-none mt-1">{caption}</span>}
          {/* Over budget: what the budget was. A phone's ring is too small for a third
              line, so there it sits under the ring instead. */}
          {(status === "over" || allSpent) && allocated > 0 && <span className="hidden sm:block text-xs text-muted-foreground leading-none"><span className="font-mono tabular-nums">{centerAmount(allocated)}</span> budget</span>}
        </span>
      </button>
      {(status === "over" || allSpent) && allocated > 0 && (
        <p className="sm:hidden text-xs text-muted-foreground leading-tight text-center -mt-0.5" aria-hidden>
          <span className="font-mono tabular-nums">{centerAmount(allocated)}</span> budget
        </p>
      )}
      {/* What the ticks on this ring are: money still to go out before payday, and when. */}
      {showsDue && (
        <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground leading-tight text-center" aria-hidden>
          <svg width="14" height="8" viewBox="0 0 14 8" className="shrink-0" style={{ color }}>
            <path d="M1.5 6.5 A 10 10 0 0 1 12.5 6.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeDasharray="1.5 1.5" strokeOpacity="0.75" />
          </svg>
          <span><span className="font-mono tabular-nums">{formatCurrency(due)}</span> due{dueWhen ? ` ${dueWhen}` : ""}</span>
        </p>
      )}
    </div>
  );
}
