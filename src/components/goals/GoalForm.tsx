"use client";

import { useState } from "react";
import { getDisplayCurrency } from "@/lib/format";
import { GOAL_NAME_MAX, type GoalFields } from "@/lib/goals";
import { cn, roundMoney } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type Field = "name" | "target" | "startAmount";

/** An amount field's value, or undefined when empty; NaN when it isn't a usable amount. */
function parseAmount(text: string): number | undefined {
  if (!text.trim()) return undefined;
  const n = roundMoney(parseFloat(text));
  return isNaN(n) || n < 0 ? NaN : n;
}

/**
 * Creates or edits a savings goal: a name, and optionally a target and what
 * was saved before the first statement. `otherNames` keeps two goals from
 * sharing a name, so they can't be mixed up in a list.
 */
export function GoalForm({ initial, otherNames, submitLabel, onSubmit, onCancel, onDelete, idPrefix = "goal" }: {
  initial?: GoalFields;
  otherNames: string[];
  submitLabel: string;
  onSubmit: (fields: GoalFields) => Promise<void>;
  onCancel: () => void;
  /** Offered when editing: deletes the goal (the caller offers an undo). */
  onDelete?: () => void;
  /** Keeps field ids apart when two forms could be on one page. */
  idPrefix?: string;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [target, setTarget] = useState(initial?.target ? String(initial.target) : "");
  const [start, setStart] = useState(initial?.startAmount ? String(initial.startAmount) : "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const currency = getDisplayCurrency().trim();

  const clearError = (field: Field) => setErrors(({ [field]: _cleared, ...rest }) => rest);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    const targetAmount = parseAmount(target);
    const startAmount = parseAmount(start);
    const next: Partial<Record<Field, string>> = {};
    if (!trimmed) next.name = "Give the goal a name";
    else if (otherNames.some((n) => n.toLowerCase() === trimmed.toLowerCase())) next.name = "You already have a goal with this name";
    if (Number.isNaN(targetAmount) || targetAmount === 0) next.target = "Enter an amount above 0, or leave it empty";
    if (Number.isNaN(startAmount)) next.startAmount = "Enter an amount, or leave it empty";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      await onSubmit({ name: trimmed, target: targetAmount, startAmount: startAmount || undefined });
    } catch {
      // The app-wide "Couldn't save" message explains it; the form stays open with what was typed.
    } finally {
      setSaving(false);
    }
  };

  const id = (field: Field) => `${idPrefix}-${field}`;
  const describedBy = (field: Field, hint?: boolean) =>
    [errors[field] && `${id(field)}-error`, hint && `${id(field)}-hint`].filter(Boolean).join(" ") || undefined;
  const fieldError = (field: Field) =>
    errors[field] && <p id={`${id(field)}-error`} className="text-xs text-destructive">{errors[field]}</p>;
  const errorClass = (field: Field) => errors[field] && "border-destructive focus-visible:ring-destructive";
  const optional = <span className="text-muted-foreground font-normal">(optional)</span>;

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id("name")}>Name</Label>
        <Input
          id={id("name")}
          value={name}
          onChange={(e) => { setName(e.target.value); clearError("name"); }}
          placeholder="e.g. Wedding"
          maxLength={GOAL_NAME_MAX}
          autoComplete="off"
          aria-required
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={describedBy("name")}
          className={cn("h-11", errorClass("name"))}
        />
        {fieldError("name")}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id("target")}>Target ({currency}) {optional}</Label>
        <Input
          id={id("target")}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={target}
          onChange={(e) => { setTarget(e.target.value); clearError("target"); }}
          placeholder="e.g. 3000"
          aria-invalid={errors.target ? true : undefined}
          aria-describedby={describedBy("target")}
          className={cn("h-11 font-mono tabular-nums", errorClass("target"))}
        />
        {fieldError("target")}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id("startAmount")}>Already saved ({currency}) {optional}</Label>
        <Input
          id={id("startAmount")}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={start}
          onChange={(e) => { setStart(e.target.value); clearError("startAmount"); }}
          placeholder="0"
          aria-invalid={errors.startAmount ? true : undefined}
          aria-describedby={describedBy("startAmount", true)}
          className={cn("h-11 font-mono tabular-nums", errorClass("startAmount"))}
        />
        <p id={`${id("startAmount")}-hint`} className="text-xs text-muted-foreground">Money you saved for this before your first statement.</p>
        {fieldError("startAmount")}
      </div>

      <div className="flex gap-3 pt-2">
        <Button variant="outline" type="button" onClick={onCancel} className="flex-1">Cancel</Button>
        <Button type="submit" disabled={saving} className="flex-1">{saving ? "Saving…" : submitLabel}</Button>
      </div>
      {onDelete && (
        <Button variant="ghost" type="button" onClick={onDelete} className="self-start -ml-2 text-destructive hover:text-destructive">
          Delete goal
        </Button>
      )}
    </form>
  );
}
