"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { notifyUndo } from "@/lib/notify";
import { formatCurrency, getPeriodLabel, getDisplayCurrency } from "@/lib/format";
import { useSaveStatus } from "@/hooks/useSaveStatus";
import type { Settings } from "@/types";
import type { SettingsChange } from "@/hooks/useSettings";
import { SaveButton } from "./SaveButton";
import { sayNotSaved } from "./saveFailed";
import { BudgetSplitFields, fromSplitDraft, splitTotal, toSplitDraft } from "./BudgetSplitFields";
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
  const savedSplit = toSplitDraft(periodBudget?.budgetRule ?? settings.defaultBudgetRule);

  // What the form was opened with (or last saved): "Unsaved changes" means a
  // difference from this, not from values that moved on in the background.
  const [base, setBase] = useState({ income: savedIncome, split: savedSplit });
  const [income, setIncome] = useState(savedIncome);
  const [split, setSplit] = useState(savedSplit);
  const { status, run } = useSaveStatus();

  const total = splitTotal(split);
  const label = getPeriodLabel(periodKey, settings.paydayOfMonth);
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
    if (total !== 100) return;
    // Only the field that was changed is written, so a split left alone keeps following Basics.
    const change = { ...(changed.income && { income }), ...(changed.split && { split: fromSplitDraft(split) }) };
    run(() =>
      updateSettings((s) => ({ ...s, monthlyBudgets: applyPeriodChange(s.monthlyBudgets, periodKey, change) }))
        // What's in effect now shows through the "moved on" check above.
        .then(() => setBase({ income, split }), (err) => { sayNotSaved(err); throw err; })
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
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">This pay period</h2>
        <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">
          {hasCustom ? (
            <>
              Changed for {label} only.{" "}
              <button type="button" onClick={useBasicsAgain} className="tap-area text-primary underline underline-offset-2">Use Basics again</button>
            </>
          ) : (
            `Same as Basics. Change anything here to set it for ${label} only.`
          )}
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3 pt-4 px-4">
          <CardTitle className="text-lg font-semibold text-foreground"><h3>Pay this period</h3></CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 flex flex-col gap-1.5">
          <Label htmlFor="period-income">Amount ({getDisplayCurrency().trim()})</Label>
          <Input
            id="period-income" type="number" inputMode="decimal" min={0} value={income} onChange={(e) => setIncome(e.target.value)}
            placeholder={settings.defaultIncome ? String(settings.defaultIncome) : "e.g. 2200"}
            aria-describedby="period-income-hint"
            className="h-11 max-w-48 font-mono tabular-nums"
          />
          <p id="period-income-hint" className="text-xs text-muted-foreground max-w-[65ch]">
            {settings.defaultIncome
              ? `Leave empty to use your usual pay (${formatCurrency(settings.defaultIncome)}). `
              : "What you expect to be paid this period. "}
            Once the payment shows up in your statement, the real amount is used instead.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3 pt-4 px-4 flex-row items-center justify-between">
          <CardTitle className="text-lg font-semibold text-foreground"><h3>Budget split</h3></CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 flex flex-col gap-3">
          <BudgetSplitFields idPrefix="period" value={split} onChange={setSplit} />
        </CardContent>
      </Card>

      <SaveButton status={status} onClick={handleSave} dirty={dirty} disabled={!dirty || total !== 100} />
    </div>
  );
}
