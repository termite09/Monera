"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, FileText, CheckCircle, AlertCircle, Trash2, Loader2, X, ChevronRight } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { useAppData } from "@/contexts/AppDataContext";
import { trashFile } from "@/lib/google/drive";
import { listStatementFiles } from "@/lib/google/folders";
import { readStatement, saveStatement, statementErrorMessage, type StatementPreview } from "@/lib/statements";
import { formatDate, formatDateSpan, formatShortDate, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatementCheck, STATEMENT_ACCEPT } from "@/components/statements/StatementCheck";
import { addedMessage, countNewRows } from "@/components/statements/newRows";
import { useBlockFileDrop } from "@/components/statements/useBlockFileDrop";
import { nextStatement } from "@/components/statements/nextStatement";
import { statementSummaries, type StatementSummary } from "./statementSummary";
import { toDateStr, type DateRange } from "@/lib/periods";
import { RevolutExportHelp } from "@/components/onboarding/RevolutExportHelp";
import { LoadMore } from "@/components/ui/LoadMore";

const PAGE_SIZE = 5;

type Status = { kind: "idle" } | { kind: "working" | "success" | "error"; message: string; added?: boolean };

/** A span that stands alone, naming the year; one month's days read "1–6 Dec 2026". */
function span(from: string, to: string): string {
  if (from !== to && from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${formatDate(to)}`;
  return formatDateSpan(from, to);
}

/** "1–6 Dec", "28 Nov – 6 Dec", "3 Dec", or with years when they differ. */
function shortSpan({ from, to }: DateRange): string {
  if (from === to) return formatShortDate(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${formatShortDate(to)}`;
  return from.slice(0, 4) === to.slice(0, 4) ? `${formatShortDate(from)} – ${formatShortDate(to)}` : formatDateSpan(from, to);
}

/** What removing a statement takes out of the figures: only the rows no other file has. */
function removeNote(summary: StatementSummary | undefined): string {
  if (!summary) return "Its transactions leave your figures unless another statement has them.";
  if (summary.onlyHere === 0) return "Everything in it is in another statement too, so removing it changes nothing.";
  const n = summary.onlyHere;
  const when = summary.onlyHereDates ? ` (${shortSpan(summary.onlyHereDates)})` : "";
  return `${plural(n, "transaction")}${when} ${n === 1 ? "is" : "are"} only in this file and would leave your figures.`;
}

export default function UploadPage() {
  const { accessToken, structure, settings, knownRows, currency, otherCurrency, transactions, coverage, statementDatesOf, statementFiles, updateSettings, refetch } = useAppData();
  const qc = useQueryClient();
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, setPending] = useState<StatementPreview | null>(null);
  // Saving the chosen file: it stays in its check until saved, so a failure can be retried.
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  // Only rows Monera doesn't have yet: re-adding an overlapping export is normal.
  const added = useMemo(() => (pending ? countNewRows(pending.content, knownRows, currency, { main: transactions.length, other: otherCurrency }) : null), [pending, knownRows, currency, transactions.length, otherCurrency]);
  // The status message takes focus when the button that led to it is gone (after Add or Remove).
  const statusRef = useRef<HTMLParagraphElement>(null);
  const focusStatus = useRef(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLButtonElement>(null);
  // The file whose bin button gets focus back after "Keep".
  const refocusBin = useRef<string | null>(null);
  // Remove takes focus once, when the confirmation opens (its button replaced the bin).
  const focusRemove = useRef(false);

  const filesKey = ["statements", structure?.statementsFolderId ?? "none"];
  const files = useQuery({
    queryKey: filesKey,
    queryFn: () => listStatementFiles(accessToken as string, structure!),
    enabled: !!accessToken && !!structure,
  });

  // Step 1: read and check the file locally. Nothing is written to Drive yet.
  const handleFile = async (file: File) => {
    setPending(null);
    setSaveError("");
    setStatus({ kind: "working", message: "Reading your file…" });
    try {
      setPending(await readStatement(file));
      setStatus({ kind: "idle" });
    } catch (err) {
      setStatus({ kind: "error", message: statementErrorMessage(err) });
    }
  };

  // Step 2: the user confirmed — save the file to their Drive folder.
  const confirmImport = async () => {
    if (!accessToken || !structure || !pending) return;
    const result = added;
    setSaving(true);
    setSaveError("");
    try {
      await saveStatement(accessToken, structure, pending);
      setPending(null);
      focusStatus.current = true;
      setStatus({ kind: "working", message: "Updating your dashboard…" });
      qc.invalidateQueries({ queryKey: filesKey });
      // Only says the dashboard is up to date once it is.
      const loaded = await refetch();
      setStatus({
        kind: "success",
        added: !!result?.fresh,
        message: !result?.fresh || result.switchesTo
          ? (result ? addedMessage(result) : "Statement added.")
          : loaded.isError
            ? `Added ${plural(result.fresh, "transaction")}, but they couldn't be loaded just now. They'll show on your dashboard.`
            : `Added ${plural(result.fresh, "transaction")}. Your dashboard is up to date.`,
      });
    } catch (err) {
      // The file stays in its check, with the reason, so it can just be tried again.
      setSaveError(statementErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (fileId: string) => {
    if (!accessToken) return;
    setDeletingId(fileId);
    try {
      await trashFile(accessToken, fileId);
      focusStatus.current = true;
      setStatus({ kind: "success", message: "Statement removed. It's in your Google Drive bin if you need it back." });
      qc.invalidateQueries({ queryKey: filesKey });
      refetch();
    } catch (err) {
      focusStatus.current = true;
      setStatus({ kind: "error", message: statementErrorMessage(err, "Couldn't remove that file. Please try again.") });
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  };

  useEffect(() => {
    if (focusStatus.current && status.kind !== "idle") {
      focusStatus.current = false;
      statusRef.current?.focus();
    }
  }, [status]);

  // Only the drop zone takes files; dropped elsewhere, the browser would open them.
  useBlockFileDrop();

  const existingFiles = files.data ?? [];
  // How many transactions each file holds, and whether other files hold them all too.
  // Counted as Transactions lists them, so a file's count matches the list its link opens.
  const summaries = useMemo(() => statementSummaries(statementFiles, currency, transactions), [statementFiles, currency, transactions]);
  // Whether a statement is due: it decides the status line and how big the drop zone is.
  const today = toDateStr(new Date());
  const next = coverage ? nextStatement(coverage.to, settings.paydayOfMonth, today) : null;
  // The drop zone stays big until there's nothing to add for a while: no statement yet, a gap, or one due.
  const compactDrop = !!coverage && coverage.gaps.length === 0 && !!next && !next.due;
  // Newest first, a page at a time, as on Transactions.
  const visibleFiles = existingFiles.slice(0, page * PAGE_SIZE);

  return (
    <PageShell>
      {/* The same bar as every page, so headings line up. Statements aren't about one
          period, and when the next one is due is said once, in the status line below. */}
      <Header
        showPeriod={false}
        offLabel={null}
        isLoading={files.isFetching}
      />
      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-foreground">Statements</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-[65ch]">
            Add your Revolut statement after each payday. Overlaps are fine: nothing counts twice.
          </p>
        </div>

        {/* One place that says whether anything needs doing: what the statements cover
            (checked against Revolut's balance between them) and when the next one is due. */}
        {coverage && (coverage.gaps.length > 0 ? (
          <section aria-labelledby="gaps-heading" className="rounded-xl border border-border bg-card px-4 py-3 flex items-start gap-3">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
            <div className="min-w-0">
              <h2 id="gaps-heading" className="text-sm font-semibold text-foreground">
                Missing {coverage.gaps.map((g) => formatDateSpan(g.from, g.to)).join(", ")}
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5 max-w-[65ch]">
                Your Revolut balance changed on those days but no statement covers them, so they aren&apos;t counted. Add a statement that includes them.
              </p>
            </div>
          </section>
        ) : next?.due ? (
          <section aria-labelledby="due-heading" className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex items-start gap-3">
            <AlertCircle size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
            <div className="min-w-0">
              <h2 id="due-heading" className="text-sm font-semibold text-foreground">
                Payday was {formatShortDate(next.payday)}. Add a statement to update your figures.
              </h2>
              <p className="text-sm text-muted-foreground mt-0.5">Yours cover {span(coverage.from, coverage.to)}, with no gaps.</p>
            </div>
          </section>
        ) : (
          <p className="flex items-start gap-2 text-sm text-foreground">
            <CheckCircle size={16} className="mt-0.5 shrink-0 text-foreground" aria-hidden />
            <span>
              <span className="font-medium">Up to date:</span> {span(coverage.from, coverage.to)}, no gaps.{" "}
              <span className="text-muted-foreground">Next statement after {next && formatShortDate(next.payday)}.</span>
            </span>
          </p>
        ))}

        {/* Drop zone — a real button, so it works from the keyboard too */}
        <input
          ref={fileInputRef}
          type="file"
          accept={STATEMENT_ACCEPT}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
        />
        <div>
        <button
          ref={dropRef}
          type="button"
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          // Moving over its own icon and text isn't leaving it.
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          disabled={status.kind === "working" || saving}
          className={cn(
            "w-full border-2 border-dashed rounded-xl cursor-pointer transition-colors disabled:cursor-wait",
            // Nothing due: one slim row. Otherwise the big target it needs to be.
            compactDrop ? "px-4 py-3 flex items-center gap-3 text-left" : "p-8 text-center",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary hover:bg-secondary"
          )}
        >
          <Upload size={compactDrop ? 20 : 32} className={cn("text-muted-foreground", compactDrop ? "shrink-0" : "mx-auto mb-3")} aria-hidden />
          <span className="block min-w-0">
            {/* Dropping a file only works with a mouse or trackpad, so phones aren't told to. */}
            <span className="block text-sm font-medium text-foreground">Choose a file<span className="hidden pointer-fine:inline">, or drop it here</span></span>
            <span className="block text-xs text-muted-foreground mt-1">CSV or Excel (.xlsx). You&apos;ll see what we found before anything is saved.</span>
          </span>
        </button>
        {/* Part of the drop zone's block: how to get the file it asks for. */}
        <RevolutExportHelp />
        </div>

        {/* Preview — confirm before writing to Drive */}
        {pending && (
          <StatementCheck
            statement={pending}
            added={added!}
            firstStatement={knownRows.ids.size === 0}
            onDone={() => { setPending(null); dropRef.current?.focus(); }}
            onAdd={confirmImport}
            onCancel={() => { setPending(null); setSaveError(""); dropRef.current?.focus(); }}
            saving={saving}
            error={saveError}
          />
        )}

        {/* Messages sit by the drop zone. */}
        {status.kind !== "idle" && (
          <Card className={cn(status.kind === "error" && "border-destructive/50")}>
            <CardContent className="p-4">
              <div className="flex items-start gap-3">
                {status.kind === "success" ? (
                  <CheckCircle size={18} className="text-foreground shrink-0 mt-0.5" aria-hidden />
                ) : status.kind === "error" ? (
                  <AlertCircle size={18} className="text-destructive shrink-0 mt-0.5" aria-hidden />
                ) : (
                  <Loader2 size={16} className="motion-safe:animate-spin text-primary shrink-0 mt-0.5" aria-hidden />
                )}
                <p ref={statusRef} tabIndex={-1} className="text-sm text-foreground focus-visible:outline-none" role={status.kind === "error" ? "alert" : "status"}>{status.message}</p>
              </div>
            </CardContent>
          </Card>
        )}


        {/* Recurring bills nudge — shown once after a successful import */}
        {status.kind === "success" && status.added && !settings.recurringNudgeDismissed && (
          <Card className="border-primary/30 bg-primary/3">
            <CardContent className="p-4 flex items-start justify-between gap-3">
              <p className="text-sm text-foreground leading-relaxed">
                Pay rent or insurance from another account? Add them as bills so Safe to spend sets that money aside.{" "}
                <Link href="/settings?tab=bills" className="underline underline-offset-2 font-medium hover:text-primary transition-colors">
                  Add bills
                </Link>
              </p>
              <button
                onClick={() => updateSettings((s) => ({ ...s, recurringNudgeDismissed: true })).catch(() => {})}
                type="button"
                className="shrink-0 size-11 -m-3 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Dismiss"
              >
                <X size={16} aria-hidden />
              </button>
            </CardContent>
          </Card>
        )}

        {/* Existing files */}
        <div>
          <h2 className="text-sm font-semibold text-foreground mb-3">Your statements</h2>
          <Card>
            <CardContent className={existingFiles.length > 0 ? "p-3" : "p-4"}>
              {files.isError ? (
                <p className="text-sm text-destructive text-center py-4" role="alert">{statementErrorMessage(files.error, "Couldn't load your statements. Please try again.")}</p>
              ) : files.isPending ? (
                <p className="text-sm text-muted-foreground text-center py-4">Loading…</p>
              ) : existingFiles.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No statements added yet</p>
              ) : (
                <div className="divide-y divide-border">
                  {visibleFiles.map((file) => {
                    // Listed by the days it covers: newer iPhone exports have random names,
                    // so the name is only in the tooltip.
                    const dates = statementDatesOf(file.id);
                    const label = dates ? `statement ${span(dates.from, dates.to)}` : file.name;
                    // What it holds, once Monera has read it.
                    const summary = statementFiles[file.id]?.rows ? summaries[file.id] : undefined;
                    const elsewhere = summary?.alsoIn === "several" ? "your other statements"
                      : summary?.alsoIn ? (() => { const d = statementDatesOf(summary.alsoIn); return d ? span(d.from, d.to) : "another statement"; })()
                      : null;
                    const confirming = confirmDeleteId === file.id;
                    return (
                    // Phones: while confirming, the warning and Keep / Remove take their own
                    // full-width lines under the row. From tablet up: a grid that keeps the
                    // warning under the dates and the buttons beside them.
                    <div key={file.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 px-2 sm:grid sm:grid-cols-[auto_1fr_auto] sm:gap-y-0">
                      <FileText size={16} className="text-muted-foreground shrink-0 sm:row-span-2" aria-hidden />
                      <div className="flex-1 min-w-0 sm:col-start-2 sm:row-start-1">
                        {dates ? (
                          <div title={file.name}>
                            {/* Opens Transactions at these dates, to see what it brought in before removing it. */}
                            <Link
                              href={`/transactions?from=${dates.from}&to=${dates.to}`}
                              className="tap-area group inline-flex items-center gap-0.5 text-sm font-medium text-foreground hover:underline underline-offset-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span>{span(dates.from, dates.to)}</span>
                              <ChevronRight size={14} className="text-muted-foreground group-hover:text-foreground" aria-hidden />
                            </Link>
                            <p className="text-xs text-muted-foreground">
                              {summary ? (
                                <>{summary.count > 0 ? plural(summary.count, "transaction") : "No transactions"}{" · "}<span>Added {formatDate(file.createdTime)}</span></>
                              ) : (
                                `Added ${formatDate(file.createdTime)}`
                              )}
                            </p>
                            {elsewhere && <p className="text-xs text-muted-foreground">All also in {elsewhere}</p>}
                          </div>
                        ) : (
                          <>
                            <p className="text-sm text-foreground truncate">{file.name}</p>
                            <p className="text-xs text-muted-foreground">{formatDate(file.createdTime)}</p>
                          </>
                        )}
                      </div>
                      {confirming ? (
                        <div className="shrink-0 flex items-center gap-1 max-sm:order-4 max-sm:basis-full max-sm:justify-end sm:col-start-3 sm:row-start-1 sm:row-span-2">
                          <button type="button"
                            onClick={() => { setConfirmDeleteId(null); refocusBin.current = file.id; }}
                            disabled={deletingId === file.id}
                            className="min-h-11 sm:min-h-8 px-3 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
                          >
                            Keep
                          </button>
                          <button type="button"
                            ref={(el) => { if (el && focusRemove.current) { focusRemove.current = false; el.focus(); } }}
                            onClick={() => handleDelete(file.id)}
                            disabled={deletingId === file.id}
                            aria-describedby={`remove-note-${file.id}`}
                            className="min-h-11 sm:min-h-8 px-3 flex items-center gap-1 rounded-md text-xs font-medium text-destructive bg-destructive/10 hover:bg-destructive/20 disabled:cursor-wait transition-colors"
                          >
                            {deletingId === file.id ? <Loader2 size={12} className="motion-safe:animate-spin" aria-hidden /> : <Trash2 size={12} aria-hidden />}
                            Remove
                          </button>
                        </div>
                      ) : (
                        <button type="button"
                          ref={(el) => { if (el && refocusBin.current === file.id) { refocusBin.current = null; el.focus(); } }}
                          onClick={() => { focusRemove.current = true; setConfirmDeleteId(file.id); }}
                          className="shrink-0 size-11 sm:size-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors sm:col-start-3 sm:row-start-1 sm:row-span-2"
                          aria-label={`Remove ${label}`}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
                      )}
                      {/* What removing it costs, before the choice: full width on phones. */}
                      {confirming && (
                        <p id={`remove-note-${file.id}`} className="text-xs text-foreground max-w-[60ch] max-sm:order-3 max-sm:basis-full sm:mt-1 sm:col-start-2 sm:row-start-2">
                          {removeNote(summary)}{" "}
                          It goes to your Google Drive bin.
                        </p>
                      )}
                    </div>
                    );
                  })}
                  <LoadMore remaining={existingFiles.length - visibleFiles.length} onClick={() => setPage((p) => p + 1)} className="rounded-md" />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
