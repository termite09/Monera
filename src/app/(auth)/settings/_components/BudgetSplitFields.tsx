import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BUDGET_SPLIT_ROWS } from "@/config/constants";
import { getCategorySwatchClass } from "@/lib/categories";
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
 * The three shares, one to a line: what each is for, its amount, its
 * percentage. The total is only mentioned when it isn't 100%. With a `fallback`
 * (Period, with Basics' split), each line says Basics' value instead of what
 * it's for, and an empty field counts as that value; the field stays truly
 * empty, so a grey number never looks like one that was typed.
 */
export function BudgetSplitFields({ idPrefix, value, onChange, fallback, pay = 0 }: {
  idPrefix: string;
  value: SplitDraft;
  onChange: (next: SplitDraft) => void;
  fallback?: SplitDraft;
  /** The pay being split: each share's amount shows beside it. 0 when there's none to go by. */
  pay?: number;
}) {
  const inEffect = withFallback(value, fallback);
  const total = splitTotal(inEffect);
  const shares = fromSplitDraft(inEffect);
  return (
    <div>
      <div className="divide-y divide-border">
        {BUDGET_SPLIT_ROWS.map(({ key, label, hint, placeholder }) => {
          const id = `${idPrefix}-${key}`;
          return (
            <div key={key} className="flex items-center gap-3 px-4 py-2.5">
              <div className="flex-1 min-w-0">
                <Label htmlFor={id} className="flex items-center gap-2">
                  <span className={cn("size-2.5 rounded-sm shrink-0", getCategorySwatchClass(label))} aria-hidden />
                  {label}<span className="sr-only"> %</span>
                </Label>
                <p id={`${id}-hint`} className="text-xs text-muted-foreground mt-0.5">
                  {fallback ? <>Basics: <span className="font-mono tabular-nums">{fallback[key]}%</span></> : hint}
                </p>
              </div>
              {pay > 0 && (
                <span id={`${id}-amount`} className="text-sm font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                  {formatCurrency((pay * shares[key]) / 100)}
                </span>
              )}
              <span className="flex items-center gap-1.5 shrink-0">
                <Input
                  id={id}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={value[key]}
                  onChange={(e) => onChange({ ...value, [key]: e.target.value })}
                  placeholder={fallback ? undefined : placeholder}
                  aria-invalid={total !== 100}
                  aria-describedby={[pay > 0 && `${id}-amount`, `${id}-hint`].filter(Boolean).join(" ")}
                  className="h-11 sm:h-10 w-16 text-right font-mono tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span className="text-sm text-muted-foreground" aria-hidden>%</span>
              </span>
            </div>
          );
        })}
      </div>
      <div aria-live="polite">
        {total !== 100 && (
          <p className="px-4 pb-3 text-xs text-destructive">
            Adds up to <span className="font-mono tabular-nums font-medium">{total}%</span>. It needs to be 100%.
          </p>
        )}
      </div>
    </div>
  );
}
