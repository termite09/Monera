"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getDisplayCurrency } from "@/lib/format";
import { useSaveStatus } from "@/hooks/useSaveStatus";
import type { Settings } from "@/types";
import { cn } from "@/lib/utils";
import type { SettingsChange } from "@/hooks/useSettings";
import { useCarryOver } from "@/hooks/useCarryOver";
import { carrySetting } from "@/lib/carryOver";
import { useAppData } from "@/contexts/AppDataContext";
import { getPeriodKey } from "@/lib/periods";
import { Field } from "./Field";
import { SaveButton } from "./SaveButton";
import { sayNotSaved } from "./saveFailed";
import { notifySaved } from "@/lib/notify";
import { MONEY_ERROR, moneyText, parseMoney } from "./money";
import { BudgetSplitFields, fromSplitDraft, splitTotal, toSplitDraft } from "./BudgetSplitFields";

const incomeText = moneyText;
const sameSplit = (a: ReturnType<typeof toSplitDraft>, b: ReturnType<typeof toSplitDraft>) =>
  a.needs === b.needs && a.wants === b.wants && a.savings === b.savings;

/** What the form was opened with (or last saved): what "Unsaved changes" and a save's edit are worked out against. */
function baseOf(settings: Settings) {
  return {
    payday: String(settings.paydayOfMonth),
    income: incomeText(settings.defaultIncome),
    split: toSplitDraft(settings.defaultBudgetRule),
    repayments: settings.repaymentsReduceSpending ?? false,
    carryOn: settings.carryOver?.on ?? false,
  };
}

/**
 * Basics: payday, standing pay, budget split, and what carries over or is paid back.
 * When the saved settings change (a save, another device) while nothing is
 * being edited, it shows the new values, so it's never stale.
 */
export function DefaultsForm({ settings, updateSettings, onDirtyChange }: {
  settings: Settings;
  updateSettings: (change: SettingsChange) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [base, setBase] = useState(() => baseOf(settings));
  const [payday, setPayday] = useState(base.payday);
  const [split, setSplit] = useState(base.split);
  const [defaultIncome, setDefaultIncome] = useState(base.income);
  const [repayments, setRepayments] = useState(base.repayments);
  const [carryOn, setCarryOn] = useState(base.carryOn);
  const { ready, today } = useAppData();
  const carry = useCarryOver();
  const { status, run } = useSaveStatus();

  const paydayValue = parseInt(payday, 10);
  const paydayValid = /^\d+$/.test(payday.trim()) && paydayValue >= 1 && paydayValue <= 31;
  const paydayNum = paydayValid ? paydayValue : Math.min(31, Math.max(1, paydayValue || 1));
  const total = splitTotal(split);
  const incomeValid = !Number.isNaN(parseMoney(defaultIncome));
  const payKnown =
    settings.salaryKeywords.length > 0 ||
    (parseMoney(defaultIncome) || 0) > 0 ||
    Object.values(settings.monthlyBudgets ?? {}).some((b) => (b.income ?? 0) > 0);
  // Money from friends needs pay to be recognisable, or pay would be taken for a friend's share.
  const friendsBlocked = repayments && !payKnown;

  const changed = {
    payday: payday !== base.payday,
    income: defaultIncome !== base.income,
    split: !sameSplit(split, base.split),
    repayments: repayments !== base.repayments,
    carryOn: carryOn !== base.carryOn,
  };
  const dirty = Object.values(changed).some(Boolean);

  // Nothing edited, but the saved values moved on: show them (React's "adjust
  // state while rendering" pattern, so there's no flash of the old values).
  const live = baseOf(settings);
  if (!dirty && JSON.stringify(live) !== JSON.stringify(base)) {
    setBase(live);
    setPayday(live.payday);
    setDefaultIncome(live.income);
    setSplit(live.split);
    setRepayments(live.repayments);
    setCarryOn(live.carryOn);
  }
  const canSave = dirty && total === 100 && paydayValid && incomeValid && !friendsBlocked;

  const handleSave = () => {
    if (!canSave) return;
    // Periods are named by the month they start in, so a payday changed in the same save counts.
    const carryFrom = getPeriodKey(today, paydayNum);
    let saved: Settings | null = null;
    // What was sent: a field typed into while the save was on its way keeps what was typed.
    const sent = { payday, defaultIncome, split, repayments, carryOn };
    const keepTyped = <T,>(was: T, done: T) => (now: T) => (now === was ? done : now);
    run(() =>
      // Only what was changed here is written, onto Drive's latest copy: a change
      // made on another device meanwhile (pay, payday, a keyword) is kept.
      updateSettings((s) => (saved = {
        ...s,
        ...(changed.payday && { paydayOfMonth: paydayNum }),
        ...(changed.income && { defaultIncome: Math.max(0, parseMoney(defaultIncome) || 0) }),
        ...(changed.split && { defaultBudgetRule: fromSplitDraft(split) }),
        ...(changed.repayments && { repaymentsReduceSpending: repayments }),
        ...(changed.carryOn && { carryOver: carrySetting(s.carryOver, carryOn ? carryFrom : null) }),
      })).then(() => {
        // Show what was saved (it can include changes made elsewhere); nothing is unsaved now.
        const done = baseOf(saved ?? settings);
        setPayday(keepTyped(sent.payday, done.payday));
        setDefaultIncome(keepTyped(sent.defaultIncome, done.income));
        setSplit(keepTyped(sent.split, done.split));
        setRepayments(keepTyped(sent.repayments, done.repayments));
        setCarryOn(keepTyped(sent.carryOn, done.carryOn));
        setBase(done);
        notifySaved("Basics saved");
      }, (err) => {
        // What was typed stays, so Save can simply be pressed again.
        sayNotSaved(err);
        throw err;
      })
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
      <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">Basics</h2>

      {/* One line each, the value on the right; a line of help only when something needs saying. */}
      <Card className="overflow-hidden">
        <CardContent className="p-0 divide-y divide-border">
          <Field id="payday" label="Payday" detail="day of the month"
            note={!paydayValid ? "Enter a day from 1 to 31." : paydayNum > 28 ? "In shorter months, the last day." : null} error={!paydayValid}>
            <Input
              id="payday" type="number" inputMode="numeric" min={1} max={31} value={payday}
              onChange={(e) => setPayday(e.target.value)} placeholder="24"
              aria-invalid={!paydayValid} aria-describedby="payday-note"
              className="h-11 sm:h-10 w-20 text-right font-mono tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </Field>
          <Field id="default-income" label="Pay per period" detail={getDisplayCurrency().trim()} note={incomeValid ? null : MONEY_ERROR} error={!incomeValid}>
            <Input
              id="default-income" type="text" inputMode="decimal" autoComplete="off" value={defaultIncome}
              onChange={(e) => setDefaultIncome(e.target.value)} placeholder="2000.00"
              aria-invalid={!incomeValid} aria-describedby="default-income-note"
              className="h-11 sm:h-10 w-32 text-right font-mono tabular-nums"
            />
          </Field>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <BudgetSplitFields idPrefix="basics" value={split} onChange={setSplit} pay={parseMoney(defaultIncome) || 0} />
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardContent className="p-0 divide-y divide-border">
          <Toggle id="carry" label="Carry over to the next pay period" checked={carryOn} onChange={setCarryOn}
            // Until the statements are in, it can't tell whether the amount was already added by hand.
            disabled={!ready}
            note={carryOn && carry.byHand ? "You've already added the last one's amount yourself, so it isn't counted again." : null}
          />
          {/* Needs pay to be recognisable, or pay would be taken for a friend's share. Already on, it can always be switched off. */}
          <Toggle id="repayments" label="Money from friends pays back my spending" checked={repayments} onChange={setRepayments}
            disabled={!payKnown && !repayments}
            note={payKnown ? null : "Add your pay first, so it's never taken for a friend's share."}
            error={friendsBlocked}
          />
        </CardContent>
      </Card>
      <SaveButton status={status} onClick={handleSave} dirty={dirty} disabled={!canSave} />
    </div>
  );
}

/** An on/off setting: the whole line can be tapped. */
function Toggle({ id, label, checked, onChange, disabled, note, error = false }: {
  id: string; label: string; checked: boolean; onChange: (on: boolean) => void; disabled: boolean; note: string | null; error?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3 px-4 py-3 min-h-12 cursor-pointer has-disabled:cursor-not-allowed">
      <span className="min-w-0">
        <span id={`${id}-label`} className="block text-sm font-medium text-foreground">{label}</span>
        {note && <span id={`${id}-note`} role={error ? "alert" : undefined} className={cn("block text-xs mt-0.5", error ? "text-destructive" : "text-muted-foreground")}>{note}</span>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${id}-label`}
        aria-describedby={note ? `${id}-note` : undefined}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
      />
    </label>
  );
}
