"use client";

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ordinal, getDisplayCurrency } from "@/lib/format";
import { useSaveStatus } from "@/hooks/useSaveStatus";
import type { Settings } from "@/types";
import { applyListChange } from "@/lib/utils";
import type { SettingsChange } from "@/hooks/useSettings";
import { useCarryOver } from "@/hooks/useCarryOver";
import { useAppData } from "@/contexts/AppDataContext";
import { addMonths, getPeriodKey } from "@/lib/periods";
import { RecognisingPay } from "./RecognisingPay";
import { ChevronDown } from "lucide-react";
import { SaveButton } from "./SaveButton";
import { sayNotSaved } from "./saveFailed";
import { MONEY_ERROR, moneyText, parseMoney } from "./money";
import { BudgetSplitFields, fromSplitDraft, splitTotal, toSplitDraft } from "./BudgetSplitFields";

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
const incomeText = moneyText;
const sameSplit = (a: ReturnType<typeof toSplitDraft>, b: ReturnType<typeof toSplitDraft>) =>
  a.needs === b.needs && a.wants === b.wants && a.savings === b.savings;
/** A keyword typed but not added yet, ready to join its list. */
const pending = (draft: string) => draft.trim().toLowerCase();
const withPending = (list: string[], draft: string) => (pending(draft) && !list.includes(pending(draft)) ? [...list, pending(draft)] : list);

/** What the form was opened with (or last saved): what "Unsaved changes" and a save's edit are worked out against. */
function baseOf(settings: Settings) {
  return {
    payday: String(settings.paydayOfMonth),
    income: incomeText(settings.defaultIncome),
    split: toSplitDraft(settings.defaultBudgetRule),
    salary: settings.salaryKeywords,
    selfTransfer: settings.selfTransferKeywords,
    savingsVault: settings.savingsVaultKeywords,
    repayments: settings.repaymentsReduceSpending ?? false,
    carryOn: settings.carryOver?.on ?? false,
  };
}

/**
 * Basics: payday, standing pay, budget split and the keywords that recognise pay.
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
  const [salary, setSalary] = useState(base.salary);
  const [selfTransfer, setSelfTransfer] = useState(base.selfTransfer);
  const [savingsVault, setSavingsVault] = useState(base.savingsVault);
  const [repayments, setRepayments] = useState(base.repayments);
  const [carryOn, setCarryOn] = useState(base.carryOn);
  const { ready, today } = useAppData();
  const carry = useCarryOver();
  // Keywords typed but not added yet still count: Save adds them.
  const [drafts, setDrafts] = useState({ salary: "", selfTransfer: "", savingsVault: "" });
  const { status, run } = useSaveStatus();

  const paydayValue = parseInt(payday, 10);
  const paydayValid = /^\d+$/.test(payday.trim()) && paydayValue >= 1 && paydayValue <= 31;
  const paydayNum = paydayValid ? paydayValue : Math.min(31, Math.max(1, paydayValue || 1));
  const total = splitTotal(split);
  const incomeValid = !Number.isNaN(parseMoney(defaultIncome));
  const payKnown =
    withPending(salary, drafts.salary).length > 0 ||
    (parseMoney(defaultIncome) || 0) > 0 ||
    Object.values(settings.monthlyBudgets ?? {}).some((b) => (b.income ?? 0) > 0);
  // Money from friends needs pay to be recognisable, or pay would be taken for a friend's share.
  const friendsBlocked = repayments && !payKnown;

  const changed = {
    payday: payday !== base.payday,
    income: defaultIncome !== base.income,
    split: !sameSplit(split, base.split),
    salary: !sameList(withPending(salary, drafts.salary), base.salary),
    selfTransfer: !sameList(withPending(selfTransfer, drafts.selfTransfer), base.selfTransfer),
    savingsVault: !sameList(withPending(savingsVault, drafts.savingsVault), base.savingsVault),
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
    setSalary(live.salary);
    setSelfTransfer(live.selfTransfer);
    setSavingsVault(live.savingsVault);
    setRepayments(live.repayments);
    setCarryOn(live.carryOn);
  }
  const canSave = dirty && total === 100 && paydayValid && incomeValid && !friendsBlocked;

  // The words themselves, quoted so they read as words, so the fold says what's
  // recognised: "Savings: “eur savings”, “vault” and 1 more".
  const describe = (words: string[], label: string) => {
    if (words.length === 0) return null;
    const shown = words.slice(0, 2).map((w) => `“${w}”`);
    const rest = words.length - shown.length;
    return `${label}: ${rest > 0 ? `${shown.join(", ")} and ${rest} more` : shown.join(" and ")}`;
  };
  const readingSummary =
    [
      describe(salary, "Pay"),
      describe(savingsVault, "Savings"),
      describe(selfTransfer, "Own transfers"),
      repayments ? "Money from friends: on" : null,
    ].filter(Boolean).join(" · ") || "Nothing set yet";

  const handleSave = () => {
    if (!canSave) return;
    const lists = {
      salary: withPending(salary, drafts.salary),
      selfTransfer: withPending(selfTransfer, drafts.selfTransfer),
      savingsVault: withPending(savingsVault, drafts.savingsVault),
    };
    // Periods are named by the month they start in, so a payday changed in the same save counts.
    const currentKey = getPeriodKey(today, paydayNum);
    const carryFrom = carry.byHand ? addMonths(currentKey, 1) : currentKey;
    let saved: Settings | null = null;
    // What was sent: a field typed into while the save was on its way keeps what was typed.
    const sent = { payday, defaultIncome, split, salary, selfTransfer, savingsVault, repayments, carryOn, drafts };
    const keepTyped = <T,>(was: T, done: T) => (now: T) => (now === was ? done : now);
    run(() =>
      // Only what was changed here is written, onto Drive's latest copy: a change
      // made on another device meanwhile (pay, payday, a keyword) is kept.
      updateSettings((s) => (saved = {
        ...s,
        ...(changed.payday && { paydayOfMonth: paydayNum }),
        ...(changed.income && { defaultIncome: Math.max(0, parseMoney(defaultIncome) || 0) }),
        ...(changed.split && { defaultBudgetRule: fromSplitDraft(split) }),
        salaryKeywords: applyListChange(s.salaryKeywords, base.salary, lists.salary),
        selfTransferKeywords: applyListChange(s.selfTransferKeywords, base.selfTransfer, lists.selfTransfer),
        savingsVaultKeywords: applyListChange(s.savingsVaultKeywords, base.savingsVault, lists.savingsVault),
        ...(changed.repayments && { repaymentsReduceSpending: repayments }),
        ...(changed.carryOn && { carryOver: carryOn ? { on: true, from: carryFrom } : { on: false } }),
      })).then(() => {
        // Show what was saved (it can include changes made elsewhere); nothing is unsaved now.
        const done = baseOf(saved ?? settings);
        setSalary(keepTyped(sent.salary, done.salary));
        setSelfTransfer(keepTyped(sent.selfTransfer, done.selfTransfer));
        setSavingsVault(keepTyped(sent.savingsVault, done.savingsVault));
        setDrafts(keepTyped(sent.drafts, { salary: "", selfTransfer: "", savingsVault: "" }));
        setPayday(keepTyped(sent.payday, done.payday));
        setDefaultIncome(keepTyped(sent.defaultIncome, done.income));
        setSplit(keepTyped(sent.split, done.split));
        setRepayments(keepTyped(sent.repayments, done.repayments));
        setCarryOn(keepTyped(sent.carryOn, done.carryOn));
        setBase(done);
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
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">Basics</h2>
        <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">Used for every pay period, unless you change one under Period.</p>
      </div>

      {/* Payday, pay and split: what everyone sets, in one card. */}
      <Card>
        <CardContent className="px-4 py-4 flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="payday">Payday (day of the month)</Label>
            <Input
              id="payday" type="number" inputMode="numeric" min={1} max={31} value={payday}
              onChange={(e) => setPayday(e.target.value)} placeholder="e.g. 24"
              aria-invalid={!paydayValid} aria-describedby="payday-hint"
              className="h-11 sm:h-10 max-w-48"
            />
            <p id="payday-hint" className={paydayValid ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
              {paydayValid
                ? `Each pay period starts on the ${ordinal(paydayNum)}${paydayNum > 28 ? ", or the last day of shorter months" : ""}.`
                : "Enter a day from 1 to 31."}
            </p>
          </div>
          <Separator />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="default-income">Pay per period ({getDisplayCurrency().trim()})</Label>
            <Input
              id="default-income" type="text" inputMode="decimal" autoComplete="off" value={defaultIncome}
              onChange={(e) => setDefaultIncome(e.target.value)} placeholder="e.g. 2000.00"
              aria-invalid={!incomeValid} aria-describedby="income-hint"
              className="h-11 sm:h-10 max-w-48 font-mono tabular-nums"
            />
            <p id="income-hint" className={incomeValid ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
              {incomeValid ? "Used until your statement shows your pay." : MONEY_ERROR}
            </p>
          </div>
          <Separator />
          <BudgetSplitFields idPrefix="basics" value={split} onChange={setSplit} showHints pay={parseMoney(defaultIncome) || 0} />
          <Separator />
          <div>
            <label className="flex items-center gap-3 min-h-11 sm:min-h-0 cursor-pointer has-disabled:cursor-not-allowed">
              <input
                type="checkbox"
                checked={carryOn}
                // Until the statements are in, it can't tell whether the amount was already added by hand.
                disabled={!ready}
                aria-describedby="carry-hint"
                onChange={(e) => setCarryOn(e.target.checked)}
                className="size-5 sm:size-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
              />
              <span className="text-sm font-medium text-foreground">Carry over to the next pay period</span>
            </label>
            <p id="carry-hint" className="pl-8 sm:pl-7 mt-0.5 text-xs text-muted-foreground max-w-[65ch]">
              Starts each pay period with what was left, or overspent, in the last one.
              {changed.carryOn && carryOn && carry.byHand && " You've already added the last one's amount yourself, so this starts from the next pay period."}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Most people never need these, so they're folded away, with what's set shown on the fold. */}
      {/* One bordered box, open or closed: what's inside reads as part of it. */}
      <details className="group rounded-xl border border-border bg-card">
        <summary className="flex items-center justify-between gap-3 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden rounded-xl group-open:rounded-b-none px-4 py-3 hover:bg-secondary/50 transition-colors">
          <span className="min-w-0">
            <span className="block text-base font-semibold text-foreground">How Monera reads your statement</span>
            <span className="block text-sm text-muted-foreground mt-0.5 truncate">{readingSummary}</span>
          </span>
          <ChevronDown size={18} className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="border-t border-border">
          <RecognisingPay
            salary={salary} setSalary={setSalary}
            selfTransfer={selfTransfer} setSelfTransfer={setSelfTransfer}
            savingsVault={savingsVault} setSavingsVault={setSavingsVault}
            repayments={repayments} setRepayments={setRepayments}
            payKnown={payKnown}
            drafts={drafts} setDrafts={setDrafts}
          />
        </div>
      </details>

      {friendsBlocked && (
        <p className="text-sm text-destructive" role="alert">
          Money from friends needs your pay amount or a pay keyword, so your pay is never taken for a friend&apos;s share.
        </p>
      )}
      <SaveButton status={status} onClick={handleSave} dirty={dirty} disabled={!canSave} />
    </div>
  );
}
