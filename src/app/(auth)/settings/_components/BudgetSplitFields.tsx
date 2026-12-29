import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BUDGET_SPLIT_ROWS } from "@/config/constants";
import { formatCurrency } from "@/lib/format";

/** Needs / Wants / Savings percentages as typed (strings, so a field can be empty mid-edit). */
export interface SplitDraft {
  needs: string;
  wants: string;
  savings: string;
}

export const toSplitDraft = (rule: { needs: number; wants: number; savings: number }): SplitDraft => ({
  needs: String(rule.needs),
  wants: String(rule.wants),
  savings: String(rule.savings),
});

/** A share can't be negative: "-10" counts as 0, so the total can't reach 100 with one. */
const share = (text: string) => Math.max(0, parseFloat(text) || 0);
export const fromSplitDraft = (d: SplitDraft) => ({
  needs: share(d.needs),
  wants: share(d.wants),
  savings: share(d.savings),
});

/** Every field empty: the split isn't set here, so the fallback (Basics') applies. */
export const splitEmpty = (d: SplitDraft) => !d.needs.trim() && !d.wants.trim() && !d.savings.trim();

/** The split in effect: a field left empty takes the fallback's value. */
export const withFallback = (d: SplitDraft, fallback?: SplitDraft): SplitDraft =>
  fallback ? { needs: d.needs.trim() || fallback.needs, wants: d.wants.trim() || fallback.wants, savings: d.savings.trim() || fallback.savings } : d;

export const splitTotal = (d: SplitDraft) => {
  const s = fromSplitDraft(d);
  return s.needs + s.wants + s.savings;
};

/**
 * The three percentage fields and their running total. With a `fallback`
 * (Period, with Basics' split), each field says Basics' value in a line under
 * it, and an empty field counts as that value. The field itself stays truly
 * empty, so a grey number never looks like one that was typed.
 */
export function BudgetSplitFields({ idPrefix, value, onChange, showHints = false, fallback, pay = 0 }: {
  idPrefix: string;
  value: SplitDraft;
  onChange: (next: SplitDraft) => void;
  showHints?: boolean;
  fallback?: SplitDraft;
  /** The pay being split: each share's amount shows under it. 0 when there's none to go by. */
  pay?: number;
}) {
  const inEffect = withFallback(value, fallback);
  const total = splitTotal(inEffect);
  const shares = fromSplitDraft(inEffect);
  return (
    <>
      {/* Side by side: three short numbers read as one split, and the form stays short on a phone. */}
      <div className="grid grid-cols-3 gap-3 max-w-sm">
        {BUDGET_SPLIT_ROWS.map(({ key, label, placeholder }) => (
          <div key={key} className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-${key}`}>{label} %</Label>
            <Input
              id={`${idPrefix}-${key}`}
              type="number"
              inputMode="decimal"
              min={0}
              value={value[key]}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
              placeholder={fallback ? undefined : placeholder}
              aria-describedby={[pay > 0 && `${idPrefix}-${key}-amount`, fallback ? `${idPrefix}-${key}-basics` : showHints && `${idPrefix}-split-hints`].filter(Boolean).join(" ") || undefined}
              className="h-11 sm:h-10"
            />
            {pay > 0 && (
              <p id={`${idPrefix}-${key}-amount`} className="text-xs sm:text-sm font-mono tabular-nums text-foreground wrap-anywhere">
                {formatCurrency((pay * shares[key]) / 100)}
              </p>
            )}
            {fallback && (
              <p id={`${idPrefix}-${key}-basics`} className="text-xs text-muted-foreground">
                Basics: <span className="font-mono tabular-nums">{fallback[key]}%</span>
              </p>
            )}
          </div>
        ))}
      </div>
      {showHints && (
        <ul id={`${idPrefix}-split-hints`} className="text-xs text-muted-foreground max-w-[65ch] flex flex-col gap-0.5">
          {BUDGET_SPLIT_ROWS.map(({ key, label, hint }) => (
            <li key={key}><span className="font-medium text-foreground">{label}</span>: {hint.toLowerCase()}</li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground max-w-[65ch]" aria-live="polite">
        Adds up to <span className={cn("font-mono tabular-nums font-medium", total !== 100 ? "text-destructive" : "text-foreground")}>{total}%</span>
        {total === 100 && pay > 0 && <> of <span className="font-mono tabular-nums">{formatCurrency(pay)}</span> pay</>}
        {total !== 100 && <span className="text-destructive">. It needs to be 100%.</span>}
      </p>
    </>
  );
}
