"use client";

import { useMemo, useState, useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { useAppData } from "@/contexts/AppDataContext";
import { listStatementFiles } from "@/lib/google/folders";
import { statementErrorMessage } from "@/lib/statements";
import { formatDaySpan } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatementCheck, STATEMENT_ACCEPT } from "@/components/statements/StatementCheck";
import { useBlockFileDrop } from "@/components/statements/useBlockFileDrop";
import { nextStatement } from "@/components/statements/nextStatement";
import { statementSummaries } from "./statementSummary";
import { RevolutExportHelp } from "@/components/onboarding/RevolutExportHelp";
import { LoadMore } from "@/components/ui/LoadMore";
import { statementsKey, useStatementUpload } from "./useStatementUpload";
import { CoverageStatus } from "./_components/CoverageStatus";
import { StatusCard } from "./_components/StatusCard";
import { StatementRow } from "./_components/StatementRow";

const PAGE_SIZE = 5;

export default function UploadPage() {
  const { today, accessToken, structure, settings, knownRows, currency, transactions, coverage, statementDatesOf, statementFiles, updateSettings } = useAppData();
  const {
    status, statusRef, pending, setPending, added, saving, saveError, setSaveError,
    deletingId, confirmDeleteId, setConfirmDeleteId, handleFile, confirmImport, handleDelete,
  } = useStatementUpload();
  const [dragging, setDragging] = useState(false);
  const [page, setPage] = useState(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLButtonElement>(null);
  // The file whose bin button gets focus back after "Keep".
  const refocusBin = useRef<string | null>(null);
  // Remove takes focus once, when the confirmation opens (its button replaced the bin).
  const focusRemove = useRef(false);
  const takeRemoveFocus = () => {
    if (!focusRemove.current) return false;
    focusRemove.current = false;
    return true;
  };
  const takeBinFocus = (fileId: string) => {
    if (refocusBin.current !== fileId) return false;
    refocusBin.current = null;
    return true;
  };

  const files = useQuery({
    queryKey: statementsKey(structure?.statementsFolderId),
    queryFn: () => listStatementFiles(accessToken as string, structure!),
    enabled: !!accessToken && !!structure,
  });

  // Only the drop zone takes files; dropped elsewhere, the browser would open them.
  useBlockFileDrop();

  const existingFiles = files.data ?? [];
  // How many transactions each file holds, and whether other files hold them all too.
  // Counted as Transactions lists them, so a file's count matches the list its link opens.
  const summaries = useMemo(() => statementSummaries(statementFiles, currency, transactions), [statementFiles, currency, transactions]);
  // Whether a statement is due: it decides the status line and how big the drop zone is.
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

        {coverage && <CoverageStatus coverage={coverage} next={next} />}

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
        {status.kind !== "idle" && <StatusCard status={status} statusRef={statusRef} />}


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
                    const dates = statementDatesOf(file.id);
                    // What it holds, once Monera has read it.
                    const summary = statementFiles[file.id]?.rows ? summaries[file.id] : undefined;
                    const elsewhere = summary?.alsoIn === "several" ? "your other statements"
                      : summary?.alsoIn ? (() => { const d = statementDatesOf(summary.alsoIn); return d ? formatDaySpan(d.from, d.to) : "another statement"; })()
                      : null;
                    return (
                      <StatementRow
                        key={file.id}
                        file={file}
                        dates={dates}
                        summary={summary}
                        elsewhere={elsewhere}
                        confirming={confirmDeleteId === file.id}
                        deleting={deletingId === file.id}
                        onAskRemove={() => { focusRemove.current = true; setConfirmDeleteId(file.id); }}
                        onKeep={() => { setConfirmDeleteId(null); refocusBin.current = file.id; }}
                        onRemove={() => handleDelete(file.id)}
                        takeRemoveFocus={takeRemoveFocus}
                        takeBinFocus={() => takeBinFocus(file.id)}
                      />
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
