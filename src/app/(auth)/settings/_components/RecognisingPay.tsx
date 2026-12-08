"use client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Info, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";

/** One sentence, with the rest behind a small info button, so each box reads at a glance. */
function Hint({ id, text, more, label }: { id?: string; text: string; more: string; label: string }) {
  const [open, setOpen] = useState(false);
  const moreId = useId();
  return (
    <div id={id} className="text-xs text-muted-foreground max-w-[65ch]">
      <p>
        {text}{" "}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={moreId}
          aria-label={`More about ${label}`}
          // A full 44px target on phones, without pushing the line apart; desktop keeps the small one.
          className="tap-area inline-flex items-center justify-center align-middle size-11 -my-3.5 -mx-3 sm:size-auto sm:m-0 text-muted-foreground hover:text-foreground"
        >
          <Info size={13} aria-hidden />
        </button>
      </p>
      <p id={moreId} hidden={!open} className="mt-1">{more}</p>
    </div>
  );
}

function KeywordEditor({ label, hint, more, placeholder, keywords, onChange, draft, setDraft }: {
  label: string;
  hint: string;
  more: string;
  placeholder: string;
  keywords: string[];
  onChange: (next: string[]) => void;
  /** What's typed but not added yet: the form counts it, and Save adds it. */
  draft: string;
  setDraft: (v: string) => void;
}) {

  const add = () => {
    const kw = draft.trim().toLowerCase();
    if (kw && !keywords.includes(kw)) onChange([...keywords, kw]);
    setDraft("");
  };

  return (
    // A part of the fold, not a card of its own: its title sits under the fold's.
    <div className="px-4 py-4 flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-sm font-semibold text-foreground">{label}</h3>
        <Hint text={hint} more={more} label={label} />
      </div>
      {keywords.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {keywords.map((kw) => (
            <Badge key={kw} variant="secondary" className="gap-1 pr-1 text-sm font-normal">
              {kw}
              <button
                type="button"
                onClick={() => onChange(keywords.filter((k) => k !== kw))}
                className="rounded-full size-11 sm:size-7 -my-3 sm:-my-1 -mr-2 sm:mr-0 flex items-center justify-center hover:bg-background/60"
                aria-label={`Remove ${kw}`}
              >
                <X size={13} />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          aria-label={`Add to ${label}`}
          className="h-11 sm:h-10"
        />
        <Button onClick={add} variant="outline" className="shrink-0 h-11 sm:h-10">
          <Plus size={16} className="mr-1.5" />
          Add
        </Button>
      </div>
    </div>
  );
}

/** The keyword lists that tell Monera which payments are pay, own transfers and savings moves. Saved by the Basics form. */
type Drafts = { salary: string; selfTransfer: string; savingsVault: string };

export function RecognisingPay({ salary, setSalary, selfTransfer, setSelfTransfer, savingsVault, setSavingsVault, repayments, setRepayments, payKnown, drafts, setDrafts }: {
  salary: string[];
  setSalary: (v: string[]) => void;
  selfTransfer: string[];
  setSelfTransfer: (v: string[]) => void;
  savingsVault: string[];
  setSavingsVault: (v: string[]) => void;
  repayments: boolean;
  setRepayments: (v: boolean) => void;
  /** Pay can be told apart: a pay keyword, or the pay amount under Basics. */
  payKnown: boolean;
  drafts: Drafts;
  setDrafts: (update: (d: Drafts) => Drafts) => void;
}) {
  const draftFor = (key: keyof Drafts) => ({ draft: drafts[key], setDraft: (v: string) => setDrafts((d) => ({ ...d, [key]: v })) });
  // Switching it on needs pay to be recognisable, or pay would be taken for a
  // friend's share. Already on, it can always be switched off.
  const canTurnOn = payKnown || repayments;
  return (
    <section aria-label="How Monera reads your statement" className="flex flex-col divide-y divide-border">

      <KeywordEditor
        label="Pay keywords"
        hint="Words from your pay's description, like your employer's name."
        more="Matching payments count as your pay, replacing the expected amount from Basics."
        placeholder="e.g. employer name"
        keywords={salary}
        onChange={setSalary}
        {...draftFor("salary")}
      />
      <KeywordEditor
        label="Your own transfers"
        hint="Money moved between your own accounts."
        more="Matching transactions are ignored, so they don't count as income or spending."
        placeholder="e.g. your full name"
        keywords={selfTransfer}
        onChange={setSelfTransfer}
        {...draftFor("selfTransfer")}
      />
      <KeywordEditor
        label="Savings and investments"
        hint="Money you put into a savings vault or an investment account."
        more="Matching payments out count as Savings, not spending, and the copy that arrives in the vault isn't counted as income."
        placeholder="e.g. eur savings"
        keywords={savingsVault}
        onChange={setSavingsVault}
        {...draftFor("savingsVault")}
      />
      <div className="px-4 py-4">
        <label className={cn("flex items-center gap-3 min-h-11 sm:items-start sm:min-h-0", canTurnOn ? "cursor-pointer" : "cursor-not-allowed")}>
          <input
            type="checkbox"
            checked={repayments}
            disabled={!canTurnOn}
            aria-describedby="repayments-hint"
            onChange={(e) => setRepayments(e.target.checked)}
            className="size-5 sm:size-4 sm:mt-0.5 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
          />
          <span className="block text-sm font-medium text-foreground">Money from friends pays back my spending</span>
        </label>
        <div className="pl-8 sm:pl-7 mt-0.5">
          {canTurnOn ? (
            <Hint
              id="repayments-hint"
              label="money from friends"
              text="A friend's share of a bill comes off your spending, instead of counting as income."
              more="Your pay is still recognised by your pay keywords and pay amount."
            />
          ) : (
            // Why it can't be switched on stays in view.
            <p id="repayments-hint" className="text-xs text-muted-foreground max-w-[65ch]">
              First add your pay amount above or a pay keyword, so your pay is never taken for a friend&apos;s share.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
