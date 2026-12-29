"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { getPeriodKey } from "@/lib/periods";
import { useAppData } from "@/contexts/AppDataContext";
import { notifySaved, notifyUndo } from "@/lib/notify";
import { formatCurrency, getPeriodLabel, getDisplayCurrency } from "@/lib/format";
import { useSaveStatus } from "@/hooks/useSaveStatus";
import type { Settings } from "@/types";
import type { SettingsChange } from "@/hooks/useSettings";
import { SaveButton } from "./SaveButton";
import { sayNotSaved } from "./saveFailed";
import { BudgetSplitFields, fromSplitDraft, splitEmpty, splitTotal, toSplitDraft, withFallback } from "./BudgetSplitFields";
import { MONEY_ERROR, parseMoney } from "./money";
import { applyPeriodChange, incomeText } from "./periodChange";

/** Pay and split for one pay period only. Mount with `key={periodKey}` so it resets per period. */
export function PeriodForm({ periodKey, settings, updateSettings, onDirtyChange }: {
  periodKey: string;
  settings: Settings;
  updateSettings: (change: SettingsChange) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const periodBudget = settings.monthlyBudgets[periodKey];
  const hasCustom = !!periodBudget;
  const savedIncome = incomeText(periodBudget?.income);
  // No split of its own: the fields stay empty, with Basics' split as their hints.
  const basicsSplit = toSplitDraft(settings.defaultBudgetRule);
  const savedSplit = periodBudget?.budgetRule ? toSplitDraft(periodBudget.budgetRule) : { needs: "", wants: "", savings: "" };

  // What the form was opened with (or last saved): "Unsaved changes" means a
  // difference from this, not from values that moved on in the background.
  const [base, setBase] = useState({ income: savedIncome, split: savedSplit });
  const [income, setIncome] = useState(savedIncome);
  const [split, setSplit] = useState(savedSplit);
  const { status, run } = useSaveStatus();

  const total = splitTotal(withFallback(split, basicsSplit));
  const incomeValid = !Number.isNaN(parseMoney(income));
  const { today: todayDate } = useAppData();
  const label = getPeriodLabel(periodKey, settings.paydayOfMonth, todayDate);
  // Says where the period shown sits, so the heading is right for any period the arrows reach.
  const today = getPeriodKey(todayDate, settings.paydayOfMonth);
  const when = periodKey === today ? "This pay period" : periodKey < today ? "Past pay period" : "Upcoming pay period";
  const changed = {
    income: income !== base.income,
    split: split.needs !== base.split.needs || split.wants !== base.split.wants || split.savings !== base.split.savings,
  };
  const dirty = changed.income || changed.split;

  // Nothing edited, but what's in effect moved on (Basics saved, another device):
  // show it, so the form is never stale and never calls an older copy unsaved.
  const live = { income: savedIncome, split: savedSplit };
  if (!dirty && JSON.stringify(live) !== JSON.stringify(base)) {
    setBase(live);
    setIncome(live.income);
    setSplit(live.split);
  }

  const handleSave = () => {
    if (total !== 100 || !incomeValid) return;
    // Only the field that was changed is written, so a split left alone keeps
    // following Basics; emptied altogether, it follows Basics again.
    const change = {
      ...(changed.income && { income }),
      ...(changed.split && { split: splitEmpty(split) ? null : fromSplitDraft(withFallback(split, basicsSplit)) }),
    };
    run(() =>
      updateSettings((s) => ({ ...s, monthlyBudgets: applyPeriodChange(s.monthlyBudgets, periodKey, change) }))
        // What's in effect now shows through the "moved on" check above.
        .then(() => { setBase({ income, split }); notifySaved(`Saved for ${label}`); }, (err) => { sayNotSaved(err); throw err; })
    );
  };

  // Drops this period's own pay and split, so Basics applies again, with Undo.
  const useBasicsAgain = () => {
    const before = periodBudget;
    const drop = (s: Settings) => {
      const rest = { ...s.monthlyBudgets };
      delete rest[periodKey];
      return { ...s, monthlyBudgets: rest };
    };
    updateSettings(drop).then(
      () => notifyUndo(`${label} uses Basics again`, () => updateSettings((s) => ({ ...s, monthlyBudgets: { ...s.monthlyBudgets, [periodKey]: before } }))),
      sayNotSaved
    );
  };

  // Tells the page about unsaved changes, so leaving can ask first.
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  return (
    // Fields scroll clear of the sticky Save bar (and the phone menu) when focused.
    <div className="flex flex-col gap-4 [&_input]:scroll-mb-40">
      <div>
        {/* The period itself is the heading; the small line above says whether it's this one. */}
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">
          <span className="block text-sm font-medium tracking-normal text-muted-foreground">{when}</span>{" "}
          {label}
        </h2>
        <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">
          {hasCustom ? (
            <>
              {/* "Set", not "Changed": its saved values can match Basics, and nothing would look different. */}
              Set for this period only.{" "}
              <button type="button" onClick={useBasicsAgain} className="tap-area text-primary underline underline-offset-2">Use Basics again</button>
            </>
          ) : (
            // The dates are already in the heading and the top bar, so they aren't repeated here.
            "Same as Basics. Change anything here for this period only."
          )}
        </p>
      </div>

      {/* Pay and split in one card, laid out like Basics. */}
      <Card>
        <CardContent className="px-4 py-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="period-income">Pay this period ({getDisplayCurrency().trim()})</Label>
            <Input
              id="period-income" type="text" inputMode="decimal" autoComplete="off" value={income} onChange={(e) => setIncome(e.target.value)}
              // Left truly empty when Basics has a pay: the usual amount is in the line below, not a grey value that looks typed.
              placeholder={settings.defaultIncome ? undefined : "e.g. 2200.00"}
              aria-invalid={!incomeValid}
              aria-describedby="period-income-hint"
              className="h-11 sm:h-10 max-w-48 font-mono tabular-nums"
            />
            <p id="period-income-hint" className={incomeValid ? "text-xs text-muted-foreground max-w-[65ch]" : "text-xs text-destructive"}>
              {!incomeValid ? MONEY_ERROR : settings.defaultIncome
                ? `Leave empty to use your usual ${formatCurrency(settings.defaultIncome)}. Your statement's real pay replaces it.`
                : "What you expect to be paid. Your statement's real pay replaces it."}
            </p>
          </div>
          <Separator />
          <BudgetSplitFields idPrefix="period" value={split} onChange={setSplit} fallback={basicsSplit} pay={parseMoney(income) || settings.defaultIncome || 0} />
        </CardContent>
      </Card>

      <SaveButton status={status} onClick={handleSave} dirty={dirty} disabled={!dirty || total !== 100 || !incomeValid} />
    </div>
  );
}
