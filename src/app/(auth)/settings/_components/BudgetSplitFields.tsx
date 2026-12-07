import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BUDGET_SPLIT_ROWS } from "@/config/constants";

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

export const splitTotal = (d: SplitDraft) => {
  const s = fromSplitDraft(d);
  return s.needs + s.wants + s.savings;
};

/** The three percentage fields and their running total. */
export function BudgetSplitFields({ idPrefix, value, onChange, showHints = false }: {
  idPrefix: string;
  value: SplitDraft;
  onChange: (next: SplitDraft) => void;
  showHints?: boolean;
}) {
  const total = splitTotal(value);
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
              placeholder={placeholder}
              aria-describedby={showHints ? `${idPrefix}-split-hints` : undefined}
              className="h-11"
            />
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
        {total !== 100 && <span className="text-destructive">. It needs to be 100%.</span>}
      </p>
    </>
  );
}
