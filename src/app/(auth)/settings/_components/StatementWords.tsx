"use client";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Info, Plus, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import type { SettingsChange } from "@/hooks/useSettings";
import { notifyUndo } from "@/lib/notify";
import { applyListChange } from "@/lib/utils";
import type { Settings } from "@/types";
import { sayNotSaved } from "./saveFailed";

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
  /** What's typed but not added yet. */
  draft: string;
  setDraft: (v: string) => void;
}) {

  const add = () => {
    const kw = draft.trim().toLowerCase();
    if (kw && !keywords.includes(kw)) onChange([...keywords, kw]);
    setDraft("");
  };

  return (
    <div className="px-4 py-4 flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h4 className="text-sm font-semibold text-foreground">{label}</h4>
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

const LISTS = [
  {
    key: "salaryKeywords", label: "Your pay",
    hint: "Words from your pay's description, like your employer's name.",
    more: "Matching payments count as your pay, replacing the amount from Basics.",
    placeholder: "e.g. employer name",
  },
  {
    key: "selfTransferKeywords", label: "Your own transfers",
    hint: "Money moved between your own accounts.",
    more: "Matching transactions are ignored, so they don't count as income or spending.",
    placeholder: "e.g. your full name",
  },
  {
    key: "savingsVaultKeywords", label: "Savings and investments",
    hint: "Money you put into a savings vault or an investment account.",
    more: "Matching payments out count as Savings, not spending, and the copy that arrives in the vault isn't counted as income.",
    placeholder: "e.g. eur savings",
  },
] as const;
type ListKey = (typeof LISTS)[number]["key"];

/**
 * The words that tell Monera which payments are pay, own transfers and savings.
 * Saved as they're added and removed, with Undo, like the rules they sit under.
 * A word typed but not added yet counts as unsaved (`onDirtyChange`).
 */
export function StatementWords({ settings, updateSettings, onDirtyChange }: {
  settings: Settings;
  updateSettings: (change: SettingsChange) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [drafts, setDrafts] = useState<Record<ListKey, string>>({ salaryKeywords: "", selfTransferKeywords: "", savingsVaultKeywords: "" });
  const dirty = Object.values(drafts).some((d) => d.trim() !== "");
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  const change = (key: ListKey, next: string[]) => {
    const before = settings[key];
    // Only this edit, onto Drive's latest copy: words changed on another device are kept.
    const save = (from: string[], to: string[]) => updateSettings((s) => ({ ...s, [key]: applyListChange(s[key], from, to) }));
    const added = next.find((w) => !before.includes(w));
    const removed = before.find((w) => !next.includes(w));
    save(before, next).then(
      () => notifyUndo(added ? `Added “${added}”` : `Removed “${removed}”`, () => save(next, before).catch(sayNotSaved)),
      (err) => {
        sayNotSaved(err);
        // What was typed comes back, ready to try again.
        if (added) setDrafts((d) => (d[key] ? d : { ...d, [key]: added }));
      }
    );
  };

  return (
    <section aria-labelledby="statement-words" className="flex flex-col gap-3">
      <div>
        <h3 id="statement-words" className="text-lg font-semibold text-foreground">Words in your statements</h3>
        <p className="text-sm text-muted-foreground mt-0.5">How Monera knows your pay, your own transfers and your savings.</p>
      </div>
      <Card>
        <CardContent className="p-0 divide-y divide-border">
          {LISTS.map(({ key, ...text }) => (
            <KeywordEditor
              key={key}
              {...text}
              keywords={settings[key]}
              onChange={(next) => change(key, next)}
              draft={drafts[key]}
              setDraft={(v) => setDrafts((d) => ({ ...d, [key]: v }))}
            />
          ))}
        </CardContent>
      </Card>
    </section>
  );
}
