"use client";

import { useEffect, useLayoutEffect, useRef, useState, useId } from "react";
import { Trash2, Plus, Search, Pencil, ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { getPeriodKey } from "@/lib/periods";
import { useAppData } from "@/contexts/AppDataContext";
import { formatCurrency, ordinal, getDisplayCurrency } from "@/lib/format";
import { generateId } from "@/lib/utils";
import { BUDGET_CATEGORIES, MONTH_NAMES } from "@/config/constants";
import { billPeriodLabel, billStatus } from "@/lib/recurring";
import { notifyUndo } from "@/lib/notify";
import { Category, RecurringPayment, Settings } from "@/types";
import type { SettingsChange } from "@/hooks/useSettings";
import { sayNotSaved } from "./saveFailed";
import { parseMoney } from "./money";

const PAGE_SIZE = 10;
/** A fresh id for a bill being added (only ever called when Add is pressed). */
const newBillId = (name: string) => generateId(`rec-${name}-${Date.now()}`);

function MonthYearPicker({ value, onChange, label, id }: { value: string; onChange: (v: string) => void; label: string; id?: string }) {
  // The app's one clock: today as "YYYY-MM-DD".
  const today = useAppData().today;
  const thisYear = Number(today.slice(0, 4));
  const years = Array.from({ length: 16 }, (_, i) => thisYear - 10 + i);
  const [year, month] = value ? value.split("-") : ["", ""];
  const set = (y: string, m: string) => onChange(y && m ? `${y}-${m}` : "");

  const labelId = useId();
  return (
    <div className="flex flex-col gap-1.5" role="group" aria-labelledby={labelId}>
      <Label id={labelId} htmlFor={id}>{label}</Label>
      <div className="grid grid-cols-2 gap-1.5">
        <NativeSelect id={id} aria-label="Month" value={month} onChange={(e) => set(year || String(thisYear), e.target.value)} className="h-11 sm:h-10 px-2">
          <option value="">Month</option>
          {MONTH_NAMES.map((n, i) => <option key={n} value={String(i + 1).padStart(2, "0")}>{n}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="Year" value={year} onChange={(e) => set(e.target.value, month || today.slice(5, 7))} className="h-11 sm:h-10 px-2">
          <option value="">Year</option>
          {years.map((yr) => <option key={yr} value={String(yr)}>{yr}</option>)}
        </NativeSelect>
      </div>
    </div>
  );
}

type BillField = "name" | "amount" | "day" | "dates";
/** What's wrong with a bill, by field, in plain words; empty when it can be saved. */
function billProblems(b: Pick<RecurringPayment, "name" | "amount" | "dayOfMonth" | "startMonth" | "endMonth">): Partial<Record<BillField, string>> {
  const problems: Partial<Record<BillField, string>> = {};
  if (b.name.trim() === "") problems.name = "Enter a name.";
  if (!(b.amount > 0)) problems.amount = "Enter an amount above 0, like 45 or 45.50.";
  if (!(b.dayOfMonth >= 1 && b.dayOfMonth <= 31)) problems.day = "Enter a day from 1 to 31.";
  if (b.startMonth && b.endMonth && b.startMonth > b.endMonth) problems.dates = "“Until” must be the same month as “From”, or later.";
  return problems;
}
const validBill = (b: Parameters<typeof billProblems>[0]) => Object.keys(billProblems(b)).length === 0;

/** A field's error under it, tied to the field for screen readers. */
function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} className="text-xs text-destructive">{message}</p> : null;
}

/**
 * Bills paid from other accounts. Every add, edit and removal saves straight
 * away and can be undone. An open edit or a half-filled "Add a bill" counts as
 * unsaved (`onDirtyChange`), so leaving asks first. Mount with a `key` to reset.
 */
export function RecurringForm({ settings, updateSettings, onDirtyChange }: {
  settings: Settings;
  updateSettings: (change: SettingsChange) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  // A new bill starts in the pay period running today, not the calendar month.
  const currentPeriod = getPeriodKey(useAppData().today, settings.paydayOfMonth);
  const items = settings.recurringPayments;
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editDraft, setEditDraft] = useState<RecurringPayment | null>(null);
  // Amount and day are typed as text while editing, so clearing a field doesn't snap it to 0 or 1.
  const [editText, setEditText] = useState({ amount: "", day: "" });
  const [editTried, setEditTried] = useState(false);
  // A line saying an open edit was closed because its bill is gone (removed elsewhere, or undone).
  const [closedNote, setClosedNote] = useState<string | null>(null);
  // What gets focus once it appears: a bill's Edit button or Name field, "Add a bill", or the add form's Name field.
  const focusNext = useRef<string | null>(null);
  const focusRef = (key: string) => (el: HTMLElement | null) => {
    if (el && focusNext.current === key) { focusNext.current = null; el.focus(); }
  };
  const startEdit = (item: RecurringPayment) => {
    setEditDraft({ ...item });
    setEditText({ amount: item.amount.toFixed(2), day: String(item.dayOfMonth) });
    setEditTried(false);
    setClosedNote(null);
    focusNext.current = `name-${item.id}`;
  };
  const closeEdit = (id: string) => {
    setEditDraft(null);
    focusNext.current = `edit-${id}`;
  };
  const editedBill = editDraft && { ...editDraft, amount: parseMoney(editText.amount) || 0, dayOfMonth: parseInt(editText.day, 10) || 0 };
  const editProblems = editTried && editedBill ? billProblems(editedBill) : {};

  // Add-form state
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState("");
  const [category, setCategory] = useState<Category>("Needs");
  // "From period" left alone (null) follows the running pay period; "" is cleared on purpose.
  const [startChoice, setStartChoice] = useState<string | null>(null);
  const startMonth = startChoice ?? currentPeriod;
  const [endMonth, setEndMonth] = useState("");
  // The add form opens on demand, except with no bills yet, when adding one is the point.
  const [adding, setAdding] = useState(false);
  // Errors show once Add has been pressed; the date options open if they're the problem.
  const [addTried, setAddTried] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  // The bill being edited is gone (removed on another device, or by an Undo): close the edit and say so.
  const editOriginal = editDraft && items.find((i) => i.id === editDraft.id);
  if (editDraft && !editOriginal) {
    setEditDraft(null);
    setClosedNote(`${editDraft.name || "That bill"} was removed, so its edit was closed.`);
  }

  const addProblems = addTried ? billProblems({ name, amount: parseMoney(amount) || 0, dayOfMonth: parseInt(day, 10) || 0, startMonth, endMonth }) : {};
  // Each change is applied to the latest bills, so quick changes in a row never undo each other.
  // Resolves with whether it saved; on failure the bills on screen have already gone back.
  const save = (change: (bills: RecurringPayment[]) => RecurringPayment[]): Promise<boolean> =>
    updateSettings((s) => ({ ...s, recurringPayments: change(s.recurringPayments) })).then(
      () => true,
      (err) => { sayNotSaved(err); return false; }
    );

  // What's typed right now, for putting a failed add or edit back without overwriting newer typing.
  const typed = useRef({ name, amount, day, editDraft });
  useLayoutEffect(() => { typed.current = { name, amount, day, editDraft }; });

  // The edit closed because its bill is gone: focus goes to adding a bill, not lost on the page.
  useEffect(() => {
    if (!closedNote || (document.activeElement && document.activeElement !== document.body)) return;
    (document.getElementById("r-add") ?? document.getElementById("r-name"))?.focus();
  }, [closedNote]);

  // What the bills running in today's pay period set aside: the point of this tab, in one figure.
  const setAside = items.filter((i) => billStatus(i, currentPeriod) === "active").reduce((sum, i) => sum + i.amount, 0);
  const filtered = items.filter((i) => !search || i.name.toLowerCase().includes(search.toLowerCase()));
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageItems = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleAddItem = () => {
    const next: RecurringPayment = {
      id: newBillId(name),
      name: name.trim(),
      amount: parseMoney(amount) || 0,
      dayOfMonth: parseInt(day, 10) || 0,
      category,
      ...(startMonth ? { startMonth } : {}),
      ...(endMonth ? { endMonth } : {}),
    };
    if (!validBill(next)) {
      setAddTried(true);
      if (billProblems(next).dates) setMoreOpen(true);
      return;
    }
    // Undo is offered once Drive has it; if the save fails, what was typed comes back.
    save((bills) => [...bills, next]).then((saved) => {
      if (saved) return notifyUndo(`Added ${next.name}`, () => save((bills) => bills.filter((b) => b.id !== next.id)));
      const now = typed.current;
      if (now.name || now.amount || now.day) return;
      setName(next.name); setAmount(amount); setDay(day); setCategory(next.category);
      setStartChoice(next.startMonth ?? ""); setEndMonth(next.endMonth ?? "");
      // The form reopens in place of "Add a bill", so focus goes to its first field.
      focusNext.current = "add-name";
      setAdding(true);
    });
    clearAdd();
    focusNext.current = "add";
  };
  const clearAdd = () => {
    setName(""); setAmount(""); setDay(""); setCategory("Needs");
    setStartChoice(null); setEndMonth("");
    setAdding(false); setAddTried(false); setMoreOpen(false);
  };

  const saveEdit = () => {
    if (!editedBill) return;
    if (!validBill(editedBill)) {
      setEditTried(true);
      return;
    }
    const edited = editedBill;
    const before = items.find((i) => i.id === edited.id);
    closeEdit(edited.id);
    if (!before || JSON.stringify(before) === JSON.stringify(edited)) return;
    save((bills) => bills.map((b) => (b.id === edited.id ? edited : b))).then((saved) => {
      if (saved) return notifyUndo(`Saved ${edited.name}`, () => save((bills) => bills.map((b) => (b.id === edited.id ? before : b))));
      // Not saved: open the edit again with what was typed, unless another edit is open.
      if (typed.current.editDraft) return;
      setEditDraft(edited);
      setEditText({ amount: editText.amount, day: editText.day });
    });
  };
  const removeItem = (id: string) => {
    const index = items.findIndex((i) => i.id === id);
    if (index === -1) return;
    const removed = items[index];
    if (editDraft?.id === id) setEditDraft(null);
    // Focus moves to the next bill (or the one before); with none left, to adding one.
    const at = filtered.findIndex((i) => i.id === id);
    const neighbour = filtered[at + 1] ?? filtered[at - 1];
    focusNext.current = neighbour ? `edit-${neighbour.id}` : items.length > 1 ? "add" : "add-name";
    save((bills) => bills.filter((b) => b.id !== id)).then((saved) => {
      // Undo puts it back where it was.
      if (saved) notifyUndo(`Removed ${removed.name}`, () =>
        save((bills) => (bills.some((b) => b.id === id) ? bills : [...bills.slice(0, index), removed, ...bills.slice(index)]))
      );
    });
  };
  const editField = (patch: Partial<RecurringPayment>) => setEditDraft((d) => d && { ...d, ...patch });

  // Typed but not saved: an edit that changes its bill, or anything filled in to add one.
  const dirty =
    (!!editedBill && !!editOriginal && JSON.stringify(editedBill) !== JSON.stringify(editOriginal)) ||
    name.trim() !== "" || amount !== "" || day !== "" || endMonth !== "" || category !== "Needs" ||
    (startChoice !== null && startChoice !== currentPeriod);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-semibold tracking-[-0.01em] text-foreground">Bills</h2>
        <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">Bills you pay from another account, like rent, insurance or the gym. Monera adds them to every pay period, so Safe to spend sets that money aside. Changes here save straight away.</p>
      </div>

      {/* Search — only worth it with a longer list */}
      {(items.length >= 6 || search) && (
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search bills…"
            aria-label="Search bills"
            className="h-11 pl-9"
          />
        </div>
      )}

      {closedNote && <p role="status" className="text-sm text-muted-foreground">{closedNote}</p>}

      {/* List */}
      <Card>
        <CardContent className="p-3 flex flex-col">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No bills yet</p>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No matches for &quot;{search}&quot;</p>
          ) : (
            <div className="divide-y divide-border">
              {pageItems.map((item) => {
                if (editDraft?.id === item.id) {
                  return (
                    <div key={item.id} className="py-3 flex flex-col gap-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="col-span-2 flex flex-col gap-1.5">
                          <Label htmlFor={`bill-name-${item.id}`}>Name</Label>
                          <Input id={`bill-name-${item.id}`} ref={focusRef(`name-${item.id}`)} value={editDraft.name} onChange={(e) => editField({ name: e.target.value })} aria-invalid={!!editProblems.name} aria-describedby={`bill-name-err-${item.id}`} className="h-11 sm:h-10" />
                          <FieldError id={`bill-name-err-${item.id}`} message={editProblems.name} />
                        </div>
                        <div className="col-span-2 grid grid-cols-[minmax(0,12rem)_7.5rem] gap-3">
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`bill-amount-${item.id}`}>Amount ({getDisplayCurrency().trim()})</Label>
                            <Input id={`bill-amount-${item.id}`} type="text" inputMode="decimal" autoComplete="off" value={editText.amount} onChange={(e) => setEditText((t) => ({ ...t, amount: e.target.value }))} aria-invalid={!!editProblems.amount} aria-describedby={`bill-amount-err-${item.id}`} className="h-11 sm:h-10 font-mono tabular-nums" />
                            <FieldError id={`bill-amount-err-${item.id}`} message={editProblems.amount} />
                          </div>
                          <div className="flex flex-col gap-1.5">
                            <Label htmlFor={`bill-day-${item.id}`}>Day of month</Label>
                            <Input id={`bill-day-${item.id}`} type="number" inputMode="numeric" min={1} max={31} value={editText.day} onChange={(e) => setEditText((t) => ({ ...t, day: e.target.value }))} aria-invalid={!!editProblems.day} aria-describedby={`bill-day-err-${item.id}`} className="h-11 sm:h-10" />
                            <FieldError id={`bill-day-err-${item.id}`} message={editProblems.day} />
                          </div>
                        </div>
                        <div className="col-span-2 flex flex-col gap-1.5">
                          <Label htmlFor={`bill-cat-${item.id}`}>Category</Label>
                          <NativeSelect id={`bill-cat-${item.id}`} value={editDraft.category} onChange={(e) => editField({ category: e.target.value as Category })} className="h-11 sm:h-10">
                            {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                          </NativeSelect>
                        </div>
                        <MonthYearPicker label="From period" value={editDraft.startMonth ?? ""} onChange={(v) => editField({ startMonth: v || undefined })} />
                        <MonthYearPicker label="Until (optional)" value={editDraft.endMonth ?? ""} onChange={(v) => editField({ endMonth: v || undefined })} />
                        <div className="col-span-2"><FieldError id={`bill-dates-err-${item.id}`} message={editProblems.dates} /></div>
                      </div>
                      <div className="flex gap-2 items-center">
                        <Button size="sm" onClick={saveEdit} className="flex-1 h-11 sm:h-10">Save</Button>
                        <Button size="sm" variant="outline" onClick={() => closeEdit(item.id)} className="flex-1 h-11 sm:h-10">Cancel</Button>
                        <button type="button" onClick={() => removeItem(item.id)} className="text-muted-foreground hover:text-destructive transition-colors size-11 sm:size-10 flex items-center justify-center rounded-md" aria-label={`Remove ${item.name}`}>
                          <Trash2 size={15} aria-hidden />
                        </button>
                      </div>
                    </div>
                  );
                }

                // "from May 2026", "until Mar 2027": part of the sentence, so lower case.
                const rangeLabel = billPeriodLabel(item)?.replace(/^(From|Until) /, (w) => w.toLowerCase());
                return (
                  <div key={item.id} className="flex items-center gap-3 py-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground wrap-break-word">{item.name}</p>
                      <p className="text-xs text-muted-foreground max-w-[65ch]">
                        On the {ordinal(item.dayOfMonth)} · {item.category}
                        {rangeLabel && ` · ${rangeLabel}`}
                      </p>
                    </div>
                    <span className="text-sm tabular-nums text-foreground font-mono">{formatCurrency(item.amount)}</span>
                    <button type="button" ref={focusRef(`edit-${item.id}`)} onClick={() => startEdit(item)} className="text-muted-foreground hover:text-foreground transition-colors size-11 sm:size-8 flex items-center justify-center rounded-md shrink-0" aria-label={`Edit ${item.name}`}>
                      <Pencil size={15} aria-hidden />
                    </button>
                    <button type="button" onClick={() => removeItem(item.id)} className="text-muted-foreground hover:text-destructive transition-colors size-11 sm:size-8 flex items-center justify-center rounded-md shrink-0" aria-label={`Remove ${item.name}`}>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {/* The whole list's figure, so it's left out while a search shows only part of it. */}
          {items.length > 0 && !search && (
            <p className="mt-1 pt-3 pb-1 border-t border-border text-sm text-muted-foreground">
              {setAside > 0 ? (
                <><span className="font-mono tabular-nums font-medium text-foreground">{formatCurrency(setAside)}</span> set aside this pay period</>
              ) : (
                "Nothing set aside this pay period"
              )}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <button
            type="button"
            onClick={() => setPage(Math.max(1, currentPage - 1))}
            disabled={currentPage === 1}
            className="h-11 sm:h-8 px-3 rounded-md border border-input disabled:opacity-40 hover:bg-secondary transition-colors"
          >
            Prev
          </button>
          <span>{currentPage} / {totalPages}</span>
          <button
            type="button"
            onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage === totalPages}
            className="h-11 sm:h-8 px-3 rounded-md border border-input disabled:opacity-40 hover:bg-secondary transition-colors"
          >
            Next
          </button>
        </div>
      )}

      {/* Add form: on demand, with the date range tucked away (most bills never need it) */}
      {!adding && items.length > 0 ? (
        <Button id="r-add" ref={focusRef("add")} onClick={() => { setAdding(true); setClosedNote(null); focusNext.current = "add-name"; }} variant="outline" className="w-full h-11">
          <Plus size={16} className="mr-1.5" aria-hidden />
          Add a bill
        </Button>
      ) : (
        <Card>
          <CardHeader className="pb-3 pt-4 px-4">
            <CardTitle className="text-lg font-semibold text-foreground"><h3>Add a bill</h3></CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="r-name">Name</Label>
              <Input id="r-name" ref={focusRef("add-name")} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Rent" aria-invalid={!!addProblems.name} aria-describedby="r-name-err" className="h-11 sm:h-10 sm:max-w-sm" />
              <FieldError id="r-name-err" message={addProblems.name} />
            </div>
            {/* The day is two digits, so its field is narrow; the amount gets the room. */}
            <div className="grid grid-cols-[minmax(0,12rem)_7.5rem] gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="r-amount">Amount ({getDisplayCurrency().trim()})</Label>
                <Input id="r-amount" type="text" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 45.00" aria-invalid={!!addProblems.amount} aria-describedby="r-amount-err" className="h-11 sm:h-10 font-mono tabular-nums" />
                <FieldError id="r-amount-err" message={addProblems.amount} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="r-day">Day of month</Label>
                <Input id="r-day" type="number" inputMode="numeric" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} placeholder="e.g. 11" aria-invalid={!!addProblems.day} aria-describedby="r-day-err" className="h-11 sm:h-10" />
                <FieldError id="r-day-err" message={addProblems.day} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="r-cat">Category</Label>
              <NativeSelect id="r-cat" value={category} onChange={(e) => setCategory(e.target.value as Category)} className="h-11 sm:h-10 sm:max-w-sm">
                {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </NativeSelect>
            </div>
            <details className="group" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
              <summary className="tap-area inline-flex items-center gap-1 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden text-sm text-primary hover:underline">
                <ChevronRight size={14} className="transition-transform group-open:rotate-90" aria-hidden />
                More options
              </summary>
              <div className="mt-3 flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-3">
                  <MonthYearPicker id="r-start" label="From period" value={startMonth} onChange={setStartChoice} />
                  <MonthYearPicker id="r-end" label="Until (optional)" value={endMonth} onChange={setEndMonth} />
                </div>
                <FieldError id="r-dates-err" message={addProblems.dates} />
                <p className="text-xs text-muted-foreground max-w-[65ch]">
                  Counts from this pay period on. Clear &quot;From&quot; to count earlier periods too; set &quot;Until&quot; for a bill that stops.
                </p>
              </div>
            </details>
            <div className="flex gap-2">
              <Button onClick={handleAddItem} className="flex-1 h-11 sm:h-10">
                <Plus size={16} className="mr-1.5" aria-hidden />
                Add bill
              </Button>
              {items.length > 0 && (
                <Button onClick={() => { clearAdd(); focusNext.current = "add"; }} variant="outline" className="h-11 sm:h-10">
                  Cancel
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

    </div>
  );
}
