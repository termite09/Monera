import { useState } from "react";
import { Panel } from "@/components/ui/panel";
import { getCategorySwatchClass } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { BUDGET_CATEGORIES } from "@/config/constants";
import { plural } from "@/lib/format";
import type { Category } from "@/types";

/** Remembers whether the user last chose to make a rule, so the panel opens the way they use it. */
const RULE_CHOICE_KEY = "monera-move-makes-rule";
function lastRuleChoice(): boolean {
  try { return localStorage.getItem(RULE_CHOICE_KEY) !== "no"; } catch { return true; }
}
function rememberRuleChoice(on: boolean) {
  try { localStorage.setItem(RULE_CHOICE_KEY, on ? "yes" : "no"); } catch { /* storage blocked: just not remembered */ }
}

/**
 * Picks a category: for the ticked rows, or for one row tapped directly (then
 * `current` is its category). For statement rows it can also make rules (one
 * per name, up to 5), so every transaction with the same name follows, past
 * and future. The choice sits above the categories, because tapping a category
 * acts at once. When no rule can be made, a muted line says why.
 */
export function CategorySheet({ open, title, current, ruleKeywords = [], ruleNames, several = false, ruleUnavailable, ruleReach = 0, onPick, onClose }: {
  open: boolean;
  title: string;
  current?: Category;
  /** The rules the row(s) would make, one per name; empty for none (a bill, a name too short, too many names). */
  ruleKeywords?: string[];
  /** The same names as the rows write them (case kept), for showing; defaults to the keywords. */
  ruleNames?: string[];
  /**
   * Several ticked rows: the rule choice starts unticked every time, as it can
   * re-file many other rows at once. One row starts as the user last chose.
   */
  several?: boolean;
  /** Why no rule is offered, shown in place of the choice; absent to say nothing. */
  ruleUnavailable?: string;
  /** How many other transactions the rule(s) would also decide. */
  ruleReach?: number;
  onPick: (category: Category, alsoRule: boolean) => void;
  onClose: () => void;
}) {
  const startValue = () => (several ? false : lastRuleChoice());
  const [alsoRule, setAlsoRule] = useState(startValue);
  // Each opening starts from the default again (the panel stays mounted between openings).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setAlsoRule(startValue());
  }
  const shown = ruleNames && ruleNames.length === ruleKeywords.length ? ruleNames : ruleKeywords;
  const ruleOn = ruleKeywords.length > 0 && alsoRule;
  return (
    <Panel open={open} onClose={onClose} title={title}>
      {ruleKeywords.length > 0 && (
        <label className="mb-3 flex items-start gap-3 px-3 py-3 rounded-lg border border-border cursor-pointer">
          <input
            type="checkbox"
            checked={alsoRule}
            onChange={(e) => { setAlsoRule(e.target.checked); if (!several) rememberRuleChoice(e.target.checked); }}
            className="size-4 mt-0.5 shrink-0 cursor-pointer accent-primary"
          />
          <span className="text-sm text-foreground">
            Do the same for every{" "}
            {shown.map((k, i) => (
              <span key={k}>
                {i > 0 && (i === shown.length - 1 ? " and " : ", ")}
                <span className="font-medium">“{k}”</span>
              </span>
            ))}
            <span className="block text-xs text-muted-foreground mt-0.5">
              {ruleReach > 0 ? `Also applies to ${plural(ruleReach, "other transaction")}, and future ones.` : "Past and future statements."}{" "}
              Saved as {ruleKeywords.length === 1 ? "a rule" : `${ruleKeywords.length} rules`} in Settings.
            </span>
          </span>
        </label>
      )}
      {ruleKeywords.length === 0 && ruleUnavailable && (
        <p className="mb-3 px-3 text-xs text-muted-foreground">{ruleUnavailable}</p>
      )}
      <div className="flex flex-col gap-1">
        {BUDGET_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            aria-current={current === cat ? "true" : undefined}
            onClick={() => onPick(cat, ruleOn)}
            className="flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-secondary transition-colors text-left"
          >
            <span className={cn("size-2.5 rounded-sm shrink-0", getCategorySwatchClass(cat))} aria-hidden />
            <span className="text-sm font-medium flex-1">{cat}</span>
            {/* How many others a rule also moves is said once, in the choice above. */}
            {current === cat && <span className="text-xs text-muted-foreground">Current</span>}
          </button>
        ))}
      </div>
    </Panel>
  );
}
