"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

function KeywordEditor({ label, hint, placeholder, keywords, onChange, draft, setDraft }: {
  label: string;
  hint: string;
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
    <Card>
      <CardHeader className="pb-3 pt-4 px-4">
        <CardTitle className="text-lg font-semibold text-foreground"><h3>{label}</h3></CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4 flex flex-col gap-3">
        <p className="text-xs text-muted-foreground max-w-[65ch]">{hint}</p>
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
            className="h-11"
          />
          <Button onClick={add} variant="outline" className="shrink-0">
            <Plus size={16} className="mr-1.5" />
            Add
          </Button>
        </div>
      </CardContent>
    </Card>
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
    <section aria-label="How Monera reads your statement" className="flex flex-col gap-4">

      <KeywordEditor
        label="Pay keywords"
        hint="Words from your pay's description, like your employer's name. Matching payments count as your pay, replacing the expected amount from Basics."
        placeholder="e.g. employer name"
        keywords={salary}
        onChange={setSalary}
        {...draftFor("salary")}
      />
      <KeywordEditor
        label="Your own transfers"
        hint="Money moved between your own accounts. Matching transactions are ignored, so they don't count as income or spending."
        placeholder="e.g. your full name"
        keywords={selfTransfer}
        onChange={setSelfTransfer}
        {...draftFor("selfTransfer")}
      />
      <KeywordEditor
        label="Savings and investments"
        hint="Money you put into a Revolut Savings vault or an investment account. Matching payments out count as Savings, not spending, and the copy that arrives in the vault isn't counted as income."
        placeholder="e.g. eur savings"
        keywords={savingsVault}
        onChange={setSavingsVault}
        {...draftFor("savingsVault")}
      />
      <Card>
        <CardContent className="px-4 py-4">
          <label className={cn("flex items-start gap-3", canTurnOn ? "cursor-pointer" : "cursor-not-allowed")}>
            <input
              type="checkbox"
              checked={repayments}
              disabled={!canTurnOn}
              aria-describedby="repayments-hint"
              onChange={(e) => setRepayments(e.target.checked)}
              className="size-4 mt-1 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
            />
            <span>
              <span className="block text-base font-semibold text-foreground">Money from friends pays back my spending</span>
              <span id="repayments-hint" className="block text-xs text-muted-foreground mt-0.5 max-w-[65ch]">
                When someone sends you their share of a bill, it takes that off your spending instead of counting as income.
                {canTurnOn
                  ? " Your pay is still recognised by your pay keywords and pay amount."
                  : " First add your pay amount above or a pay keyword, so your pay is never taken for a friend's share."}
              </span>
            </span>
          </label>
        </CardContent>
      </Card>
    </section>
  );
}
