"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAppData } from "@/contexts/AppDataContext";
import { trashFile } from "@/lib/google/drive";
import { readStatement, saveStatement, statementErrorMessage, type StatementPreview } from "@/lib/statements";
import { plural } from "@/lib/format";
import { addedMessage, countNewRows } from "@/components/statements/newRows";

export type UploadStatus = { kind: "idle" } | { kind: "working" | "success" | "error"; message: string; added?: boolean };

/** The query key of the statement files listing. */
export const statementsKey = (statementsFolderId: string | undefined) => ["statements", statementsFolderId ?? "none"];

/**
 * Adding and removing statements: read and check a file locally, save it once
 * confirmed, move one to the Drive bin, and the status line that says how it
 * went (it takes focus when the button that led to it is gone).
 */
export function useStatementUpload() {
  const { accessToken, structure, knownRows, currency, otherCurrency, transactions, refetch } = useAppData();
  const qc = useQueryClient();
  const filesKey = statementsKey(structure?.statementsFolderId);
  const [status, setStatus] = useState<UploadStatus>({ kind: "idle" });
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

  return {
    status, statusRef, pending, setPending, added, saving, saveError, setSaveError,
    deletingId, confirmDeleteId, setConfirmDeleteId,
    handleFile, confirmImport, handleDelete,
  };
}
