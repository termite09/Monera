"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Upload, Loader2, ArrowRight, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAppData } from "@/contexts/AppDataContext";
import { payKeywordFor } from "@/lib/earlyPay";
import { readStatement, saveStatement, statementErrorMessage, type StatementPreview } from "@/lib/statements";
import { StatementCheck, STATEMENT_ACCEPT } from "@/components/statements/StatementCheck";
import { addedMessage, countNewRows } from "@/components/statements/newRows";
import { useBlockFileDrop } from "@/components/statements/useBlockFileDrop";
import { formatCurrency, formatShortDate, getDisplayCurrency, ordinal, plural, senderName } from "@/lib/format";
import { addOnce, cn } from "@/lib/utils";
import { findPayCandidate, suggestedPayday } from "@/lib/budget";
import { needsChoices, needsRules } from "@/lib/needsChoices";
import { NeedsStep } from "@/components/onboarding/NeedsStep";
import { RevolutExportHelp } from "@/components/onboarding/RevolutExportHelp";
import { BUDGET_SPLIT_ROWS } from "@/config/constants";
import { getCategorySwatchClass } from "@/lib/categories";
import { markOnboardedThisSession } from "@/components/onboarding/AppTour";

// The statement comes straight after payday: it's what makes Monera useful, and
// it lets the pay step show the deposit it found instead of asking from scratch.
// Then what's a Need, so the first dashboard has the budgets right.
const STEPS = ["payday", "statement", "pay", "needs", "split"] as const;
type Step = (typeof STEPS)[number];


export function Onboarding() {
  const { accessToken, structure, settings, transactions, rules, knownRows, currency, otherCurrency, updateSettings, updateRules, refetch } = useAppData();

  const [step, setStep] = useState<Step>("payday");
  // Each new step's heading takes focus, so keyboard and screen-reader users hear
  // where they are (the button they pressed is gone). Not on first load.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    headingRef.current?.focus();
  }, [step]);
  const [uploadState, setUploadState] = useState<"idle" | "reading" | "uploading" | "done" | "error">("idle");
  // The chosen statement, waiting for "Add to Monera": nothing is saved before that.
  const [pending, setPending] = useState<StatementPreview | null>(null);
  const [uploadMsg, setUploadMsg] = useState("");
  // Why saving the chosen file failed: shown in its check, which stays so it can be retried.
  const [saveError, setSaveError] = useState("");
  // "Choose a file" gets focus back when the check it was swapped for goes away.
  const refocusChoose = useRef(false);
  // A fresh account's payday is the default 1; leave it empty so it's a real choice.
  const [payday, setPayday] = useState(settings.onboarded || settings.paydayOfMonth > 1 ? String(settings.paydayOfMonth) : "");
  const [salary, setSalary] = useState(settings.defaultIncome ? String(settings.defaultIncome) : "");
  // New accounts start from the 50 / 30 / 20 split the copy recommends.
  const [split, setSplit] = useState(settings.onboarded ? settings.defaultBudgetRule : { needs: 50, wants: 30, savings: 20 });
  // The pay step's answer, tied to the deposit it was given for: if that deposit
  // changes (a different statement), the old answer doesn't carry over.
  const [choice, setChoice] = useState<{ id: string; value: "yes" | "no" } | null>(null);
  const [finishing, setFinishing] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // The places to sort into Needs, and those ticked so far (saved when setup finishes).
  const needs = useMemo(() => needsChoices(transactions, rules), [transactions, rules]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const toggleNeed = (keyword: string) =>
    setTicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(keyword)) next.add(keyword);
      return next;
    });
  // Nothing to sort without a statement, so that step is left out once one was skipped.
  const beforePay = step === "payday" || step === "statement";
  const steps = STEPS.filter((s) => s !== "needs" || s === step || beforePay || needs.length > 0 || ticked.size > 0);
  const index = steps.indexOf(step);
  const uploaded = uploadState === "done" || transactions.length > 0;
  const splitTotal = split.needs + split.wants + split.savings;
  const splitValid = splitTotal === 100;
  const paydayNum = parseInt(payday, 10);
  const paydayValid = paydayNum >= 1 && paydayNum <= 31;
  const payCandidate = useMemo(() => findPayCandidate(transactions), [transactions]);
  const payChoice = choice && payCandidate && choice.id === payCandidate.id ? choice.value : null;
  const setPayChoice = (value: "yes" | "no") => payCandidate && setChoice({ id: payCandidate.id, value });
  const busy = uploadState === "reading" || uploadState === "uploading";
  const confirmedPay = payCandidate && payChoice === "yes" ? payCandidate.amount : null;
  const pay = confirmedPay ?? Math.max(0, parseFloat(salary) || 0);
  const symbol = getDisplayCurrency().trim();
  // Only rows Monera doesn't have yet: re-adding an overlapping export is normal.
  const added = useMemo(() => (pending ? countNewRows(pending.content, knownRows, currency, { main: transactions.length, other: otherCurrency }) : null), [pending, knownRows, currency, transactions.length, otherCurrency]);
  // Set by "Make the Xth your payday", which confirms it in place of the offer.
  const [paydayFixed, setPaydayFixed] = useState<number | null>(null);
  const paydayFixedRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (paydayFixed !== null) paydayFixedRef.current?.focus(); }, [paydayFixed]);
  const [dragging, setDragging] = useState(false);
  useBlockFileDrop();

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setUploadState("reading");
    setUploadMsg("");
    setSaveError("");
    try {
      setPending(await readStatement(file));
      setUploadState("idle");
    } catch (err) {
      setUploadState("error");
      setUploadMsg(statementErrorMessage(err));
    }
  };

  const addPending = async () => {
    if (!pending || !accessToken || !structure) return;
    const result = added;
    setSaveError("");
    setUploadState("uploading");
    try {
      await saveStatement(accessToken, structure, pending);
      setPending(null);
      // Wait for the transactions, so the pay step can show the deposit it found.
      const loaded = await refetch();
      setUploadState("done");
      const message = result ? addedMessage(result) : "Statement added.";
      setUploadMsg(
        loaded.isError && result?.fresh
          ? `Added ${plural(result.fresh, "transaction")}, but they couldn't be loaded just now. They'll show on your dashboard.`
          : message
      );
      // Straight on, unless they've already moved: the confirmation shows on the next step.
      setStep((s) => (s === "statement" ? "pay" : s));
    } catch (err) {
      // The file stays chosen, with the reason, so "Add to Monera" can just be tried again.
      setUploadState("idle");
      setSaveError(statementErrorMessage(err));
    }
  };

  const finish = async () => {
    if (!splitValid) return;
    setFinishing(true);
    const day = Math.min(31, Math.max(1, paydayNum || 1));
    try {
      // Persist payday, standing pay, budget split, and mark onboarding complete
      // in one write (what's a Need goes in the rules file, just before). Tours wait until the next visit so the first look at the
      // dashboard isn't covered by a sheet.
      markOnboardedThisSession();
      // Before setup is marked done: if this fails, setup stays open to try again.
      const sorted = needsRules(rules, needs, ticked);
      if (sorted !== rules) await updateRules(sorted, rules);
      // A confirmed deposit is saved as a pay keyword, exactly as "Is this your
      // pay?" on the dashboard does, so that question isn't asked again.
      const keyword = confirmedPay && payCandidate ? payKeywordFor(payCandidate.description) : null;
      await updateSettings((s) => ({
        ...s,
        paydayOfMonth: day,
        defaultIncome: pay,
        defaultBudgetRule: split,
        salaryKeywords: keyword ? addOnce(s.salaryKeywords, keyword) : s.salaryKeywords,
        // A "No" is remembered, so the dashboard never counts that deposit as pay or asks again.
        notPayIds: payCandidate && payChoice === "no" ? addOnce(s.notPayIds, payCandidate.id) : s.notPayIds,
        // A friend's share of a purchase comes off spending (see paidBackIds). Only
        // with pay known, or pay itself could be taken for a friend's share.
        repaymentsReduceSpending: pay > 0,
        onboarded: true,
      }));
    } catch {
      // The app-wide "Couldn't save" message explains it; setup stays open to try again.
    } finally {
      setFinishing(false);
    }
  };

  const canContinue =
    step === "payday" ? paydayValid :
    step === "pay" ? !payCandidate || payChoice !== null :
    step === "split" ? splitValid :
    true;
  const isLast = index === steps.length - 1;

  const next = () => {
    if (!canContinue) return;
    if (isLast) finish();
    else setStep(steps[index + 1]);
  };

  return (
        // Phones: the buttons sit at the bottom of the screen (no nav bar here, only the
    // shell's 1.5rem). Wider screens: they follow the content instead of floating far below.
    <div
      className="p-4 max-w-md mx-auto flex flex-col pt-6 min-h-[calc(100dvh-1.5rem)] md:min-h-0"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">Setting up Monera</span>
        <span className="text-sm text-muted-foreground">Step {index + 1} of {steps.length}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Setup progress"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={index + 1}
        aria-valuetext={`Step ${index + 1} of ${steps.length}`}
        className="mt-3 flex gap-1"
      >
        {steps.map((s, i) => (
          <span key={s} className={cn("h-1 flex-1 rounded-full transition-colors", i <= index ? "bg-primary" : "bg-border")} />
        ))}
      </div>

      <form
        className="flex flex-col flex-1 mt-8"
        onSubmit={(e) => { e.preventDefault(); if (!(step === "statement" && pending)) next(); }}
      >
        {step === "payday" && (
          <section className="flex flex-col gap-2">
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-foreground focus-visible:outline-none">When do you get paid?</h1>
            <p className="text-base leading-relaxed text-foreground/80">
              Monera follows your pay, not the calendar: each pay period runs from one payday to the next.
            </p>
            <Label htmlFor="ob-payday" className="mt-4">Day of the month</Label>
            <Input
              id="ob-payday"
              type="number"
              inputMode="numeric"
              min={1}
              max={31}
              placeholder="e.g. 24"
              value={payday}
              onChange={(e) => setPayday(e.target.value)}
              className="h-12 w-32 text-base font-mono tabular-nums"
            />
            <p className="text-sm text-muted-foreground min-h-5" aria-live="polite">
              {payday === ""
                ? ""
                : !paydayValid
                  ? "Enter a day between 1 and 31."
                  : paydayNum > 28
                    ? `Your pay periods will start on the ${ordinal(paydayNum)}, or the last day of shorter months.`
                    : `Your pay periods will start on the ${ordinal(paydayNum)}.`}
            </p>
          </section>
        )}

        {step === "pay" && (
          <section className="flex flex-col gap-2">
            {uploadState === "done" && (
              <p className="mb-4 flex items-center gap-2 text-sm text-foreground" role="status">
                <Check size={16} aria-hidden /> {uploadMsg}
              </p>
            )}
            {payCandidate ? (
              <>
                <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-foreground focus-visible:outline-none">Is this your pay?</h1>
                <p className="text-base leading-relaxed text-foreground/80">
                  We found <span className="font-medium text-foreground font-mono tabular-nums">{formatCurrency(payCandidate.amount)}</span> from{" "}
                  {senderName(payCandidate.description)} on {formatShortDate(payCandidate.date)}.
                </p>
                <fieldset className="mt-4 flex flex-col gap-2">
                  <legend className="sr-only">Is this your pay?</legend>
                  {([["yes", "Yes, that's my pay"], ["no", "No, I'll enter my pay"]] as const).map(([value, label]) => (
                    <label
                      key={value}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border px-4 min-h-12 cursor-pointer transition-colors",
                        payChoice === value ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-secondary"
                      )}
                    >
                      <input type="radio" name="pay-choice" value={value} checked={payChoice === value} onChange={() => setPayChoice(value)} className="size-4 accent-primary" />
                      <span className="text-base text-foreground">{label}</span>
                    </label>
                  ))}
                </fieldset>
                {/* Pay landing on a very different day than the payday given: offer to fix the payday now. */}
                {payChoice === "yes" && paydayValid && (() => {
                  // Confirmed in place, with focus kept here: the button that was pressed is gone.
                  if (paydayFixed === paydayNum) {
                    return (
                      <p
                        ref={paydayFixedRef}
                        tabIndex={-1}
                        role="status"
                        className="mt-3 flex items-center gap-2 text-sm text-foreground focus-visible:outline-none"
                      >
                        <Check size={16} aria-hidden /> Payday changed to the {ordinal(paydayNum)}.
                      </p>
                    );
                  }
                  // Measured between real dates, so month-end pay for a payday on the 1st fits.
                  const day = suggestedPayday(payCandidate.date, paydayNum);
                  if (day === null) return null;
                  return (
                    <p className="mt-3 text-sm text-foreground/80">
                      This arrived on the {ordinal(day)}.{" "}
                      <button type="button" onClick={() => { setPayday(String(day)); setPaydayFixed(day); }} className="tap-area text-primary underline underline-offset-2">
                        Make the {ordinal(day)} your payday
                      </button>
                    </p>
                  );
                })()}
              </>
            ) : (
              <>
                <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-foreground focus-visible:outline-none">How much do you get paid?</h1>
                <p className="text-base leading-relaxed text-foreground/80">
                  Roughly what lands each payday, after tax. If your pay shows up in a statement, Monera uses that amount. Not sure? Leave it blank.
                </p>
              </>
            )}
            {(!payCandidate || payChoice === "no") && (
              <>
                <Label htmlFor="ob-salary" className="mt-4">Pay per period</Label>
                <div className="flex items-center gap-2">
                  <span className="text-base text-muted-foreground font-mono">{symbol}</span>
                  <Input
                    id="ob-salary"
                    type="number"
                    min={0}
                    inputMode="decimal"
                    placeholder="e.g. 2400"
                    value={salary}
                    onChange={(e) => setSalary(e.target.value)}
                    className="h-12 w-40 text-base font-mono tabular-nums"
                  />
                </div>
              </>
            )}
          </section>
        )}

        {step === "needs" && <NeedsStep headingRef={headingRef} choices={needs} ticked={ticked} onToggle={toggleNeed} />}

        {step === "split" && (
          <section className="flex flex-col gap-2">
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-foreground focus-visible:outline-none">How would you like to split your pay?</h1>
            <p className="text-base leading-relaxed text-foreground/80">
              Monera checks your spending against this each pay period. Most people start with 50 / 30 / 20 and adjust later.
            </p>
            <div className="mt-4 rounded-xl border border-border bg-card divide-y divide-border">
              {BUDGET_SPLIT_ROWS.map(({ key, label, hint }) => (
                <div key={key} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <Label htmlFor={`ob-${key}`} className="flex items-center gap-2 text-base font-semibold">
                      <span className={cn("size-2.5 rounded-sm", getCategorySwatchClass(label))} aria-hidden />
                      {label}
                    </Label>
                    <p className="text-sm text-muted-foreground mt-0.5">{hint}</p>
                  </div>
                  <div className="text-right">
                    <div className="flex items-center gap-1">
                      <Input
                        id={`ob-${key}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={100}
                        value={String(split[key])}
                        onChange={(e) => setSplit((s) => ({ ...s, [key]: Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)) }))}
                        className="h-11 w-16 text-right font-mono tabular-nums"
                      />
                      <span className="text-sm text-muted-foreground">%</span>
                    </div>
                    {pay > 0 && (
                      <p className="text-xs text-muted-foreground font-mono tabular-nums mt-1">
                        {formatCurrency((pay * split[key]) / 100)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <p className={cn("text-sm flex items-center gap-1.5", splitValid ? "text-muted-foreground" : "text-destructive")} aria-live="polite">
              {splitValid ? (
                <><Check size={14} className="text-foreground" aria-hidden />Adds up to 100%{pay > 0 && <> of your <span className="font-mono tabular-nums">{formatCurrency(pay)}</span> pay</>}</>
              ) : (
                <><AlertCircle size={14} aria-hidden />Adds up to {splitTotal}%. It needs to be 100%.</>
              )}
            </p>
          </section>
        )}

        {step === "statement" && (
          // A statement can be dropped anywhere on this step, as on Statements.
          <section
            className={cn("flex flex-col gap-2 rounded-xl transition-colors", dragging && "bg-primary/5 outline-2 outline-dashed outline-primary outline-offset-8")}
            onDragOver={(e) => { if (!pending && !busy) { e.preventDefault(); setDragging(true); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!pending && !busy) handleFile(e.dataTransfer.files[0]);
            }}
          >
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-foreground focus-visible:outline-none">Add your first statement</h1>
            <p className="text-base leading-relaxed text-foreground/80">
              Export a CSV or Excel statement from Revolut and add it here. It&apos;s saved to a private Monera folder in your own Google Drive.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept={STATEMENT_ACCEPT}
              className="hidden"
              onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ""; }}
            />
            {pending ? (
              <div className="mt-4">
                <StatementCheck
                  statement={pending}
                  added={added!}
                  firstStatement={knownRows.ids.size === 0}
                  onAdd={addPending}
                  onDone={() => {
                    setPending(null);
                    setUploadState("done");
                    setUploadMsg("Already in Monera, nothing new.");
                    setStep("pay");
                  }}
                  // Opens the file picker straight away; if that's closed, focus is back on "Choose a file".
                  onCancel={() => { setPending(null); setSaveError(""); refocusChoose.current = true; fileRef.current?.click(); }}
                  cancelLabel="Choose another"
                  saving={uploadState === "uploading"}
                  error={saveError}
                />
              </div>
            ) : uploaded ? (
              <p className="mt-4 flex items-center gap-2 text-sm text-foreground" role="status">
                <Check size={16} className="text-foreground" aria-hidden /> {uploadMsg || "Statement added."}
              </p>
            ) : (
              <>
                <Button
                  ref={(el) => { if (el && refocusChoose.current) { refocusChoose.current = false; el.focus(); } }}
                  type="button"
                  className="mt-4 h-12 self-start px-6"
                  disabled={uploadState === "reading" || uploadState === "uploading"}
                  onClick={() => fileRef.current?.click()}
                >
                  {uploadState === "reading" || uploadState === "uploading" ? (
                    <><Loader2 size={16} className="mr-1.5 motion-safe:animate-spin" aria-hidden /> {uploadState === "reading" ? "Reading…" : "Adding…"}</>
                  ) : (
                    <><Upload size={16} className="mr-1.5" aria-hidden /> Choose a file</>
                  )}
                </Button>
                {uploadState === "error" && (
                  <p className="flex items-start gap-1.5 text-sm text-destructive" role="alert">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden /> {uploadMsg}
                  </p>
                )}
                <RevolutExportHelp open />
              </>
            )}
          </section>
        )}

        <div className="mt-auto md:mt-0 pt-8">
          <div className={cn("grid gap-2", index > 0 ? "grid-cols-[1fr_2fr]" : "grid-cols-1")}>
            {index > 0 && (
              <Button type="button" variant="outline" className="h-12" disabled={busy || finishing} onClick={() => setStep(steps[index - 1])}>
                Back
              </Button>
            )}
            {step === "statement" && (pending || !uploaded) ? (
              // Answer the check first, so a chosen statement is never skipped by accident
              // (and no button sits there doing nothing); otherwise skipping is offered,
              // but quietly: adding one is the point.
              pending ? null : (
                <Button key="skip" type="submit" variant="ghost" className="h-12 text-muted-foreground" disabled={busy}>
                  I&apos;ll add one later
                </Button>
              )
            ) : (
              <Button type="submit" className="h-12" disabled={!canContinue || finishing}>
                {finishing && <Loader2 size={16} className="mr-1.5 motion-safe:animate-spin" aria-hidden />}
                {isLast ? "Go to my dashboard" : "Continue"}
                {!finishing && <ArrowRight size={16} className="ml-1.5" aria-hidden />}
              </Button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
