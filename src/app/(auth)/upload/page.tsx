"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, FileText, CheckCircle, AlertCircle, Trash2, Loader2, X } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { useAppData } from "@/contexts/AppDataContext";
import { trashFile } from "@/lib/google/drive";
import { listStatementFiles } from "@/lib/google/folders";
import { readStatement, saveStatement, statementErrorMessage, type StatementPreview } from "@/lib/statements";
import { formatDate, formatDateSpan, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatementCheck, STATEMENT_ACCEPT } from "@/components/statements/StatementCheck";
import { addedMessage, countNewRows } from "@/components/statements/newRows";
import { useBlockFileDrop } from "@/components/statements/useBlockFileDrop";
import { RevolutExportHelp } from "@/components/onboarding/RevolutExportHelp";
import { LoadMore } from "@/components/ui/LoadMore";

const PAGE_SIZE = 5;

type Status = { kind: "idle" } | { kind: "working" | "success" | "error"; message: string; added?: boolean };

export default function UploadPage() {
  const { accessToken, structure, settings, knownRows, currency, otherCurrency, transactions, coverage, statementDatesOf, updateSettings, refetch } = useAppData();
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
  // Newest first, a page at a time, as on Transactions.
  const visibleFiles = existingFiles.slice(0, page * PAGE_SIZE);

  return (
    <PageShell>
      {/* The same bar as every page, so headings line up; statements aren't about one period. */}
      <Header showPeriod={false} offLabel={null} isLoading={files.isFetching} />
      <div className="p-4 max-w-2xl mx-auto flex flex-col gap-4 pt-6 md:max-w-[1040px] md:mx-0 md:px-6 min-[100rem]:mx-auto">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.01em] text-foreground">Statements</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-[65ch]">
            Add your Revolut statement once per pay period.
          </p>
        </div>

        {/* What the statements cover, checked against Revolut's balance between them. */}
        {coverage && (coverage.gaps.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle size={16} className="shrink-0 text-foreground" aria-hidden />
            Your statements cover {formatDateSpan(coverage.from, coverage.to)}, with no gaps.
          </p>
        ) : (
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
        ))}

        {/* Drop zone — a real button, so it works from the keyboard too */}
        <input
          ref={fileInputRef}
          type="file"
          accept={STATEMENT_ACCEPT}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ""; }}
        />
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
            "w-full border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors disabled:cursor-wait",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary hover:bg-secondary"
          )}
        >
          <Upload size={32} className="mx-auto mb-3 text-muted-foreground" aria-hidden />
          {/* Dropping a file only works with a mouse or trackpad, so phones aren't told to. */}
          <span className="block text-sm font-medium text-foreground">Choose a file<span className="hidden pointer-fine:inline">, or drop it here</span></span>
          <span className="block text-xs text-muted-foreground mt-1">CSV or Excel (.xlsx). You&apos;ll see what we found before anything is saved.</span>
        </button>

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

        {/* Messages sit by the drop zone, not below the export help. */}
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


        <RevolutExportHelp />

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
                    // The days it covers say more than when it was added (newer iPhone exports have random names).
                    const dates = statementDatesOf(file.id);
                    return (
                    <div key={file.id} className="flex items-center gap-3 py-3 px-2">
                      <FileText size={16} className="text-muted-foreground shrink-0" aria-hidden />
                      <div className="flex-1 min-w-0">
                        {dates ? (
                          <>
                            <p className="text-sm font-medium text-foreground">{formatDateSpan(dates.from, dates.to)}</p>
                            {/* Long file names shorten; the day it was added always shows. */}
                            <p className="text-xs text-muted-foreground flex min-w-0">
                              <span className="truncate">{file.name}</span>
                              <span className="shrink-0 whitespace-pre"> · added {formatDate(file.createdTime)}</span>
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-sm text-foreground truncate">{file.name}</p>
                            <p className="text-xs text-muted-foreground">{formatDate(file.createdTime)}</p>
                          </>
                        )}
                      </div>
                      {confirmDeleteId === file.id ? (
                        <div className="shrink-0 flex items-center gap-1">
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
                          className="shrink-0 size-11 sm:size-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-destructive hover:bg-secondary transition-colors"
                          aria-label={`Remove ${file.name}`}
                        >
                          <Trash2 size={14} aria-hidden />
                        </button>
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
