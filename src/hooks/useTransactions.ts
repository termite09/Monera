import { useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Transaction, Category, CategoryRule, Settings, StatementCoverage, CurrencyExchange, RecurringPayment } from "@/types";
import { DriveStructure, listStatementFiles, readAppFile, updateAppFile } from "@/lib/google/folders";
import { readFile, writeFile } from "@/lib/google/drive";
import { fileChange, updateAppFiles } from "@/lib/google/appFiles";
import { packJson, unpackJson } from "@/lib/google/packedJson";
import { parseCSV } from "@/lib/parser";
import { filterInternalTransfers, withoutOwnBankTransfers, withoutTypedIn } from "@/lib/transfers";
import { mergeTransactions, nextExcludedIds } from "@/lib/dedup";
import { DriveAuthError } from "@/lib/errors";
import { currencyCode } from "@/lib/format";
import type { FileSpan } from "@/lib/coverage";
import { generateId } from "@/lib/utils";
import { expectedPayOf, userChangesApplier } from "@/lib/pipeline";
import { useWriteQueue } from "@/hooks/useWriteQueue";
import { refuseSaveSignedOut } from "@/lib/notify";
import { billIdMoves, getRecurringInRange, rehomeBillChoices } from "@/lib/recurring";
import { parseDateStr } from "@/lib/periods";

/** A statement file, parsed: its transactions, the payments it shows as cancelled, and what it covers. */
type ParsedFile = { transactions: Transaction[]; cancelled: string[]; coverage: StatementCoverage[]; exchanges: CurrencyExchange[] };
type ParseCache = Record<string, ParsedFile>;
type Overrides = Record<string, Category>;
/** Ids (aliases included) and match keys of every row loaded from Drive. */
export interface KnownRows { ids: Set<string>; matchKeys: Set<string> }

export function knownRowsOf(txs: Transaction[]): KnownRows {
  const ids = new Set<string>();
  const matchKeys = new Set<string>();
  for (const t of txs) {
    ids.add(t.id);
    t.aliases?.forEach((a) => ids.add(a));
    if (t.matchKey) matchKeys.add(t.matchKey);
  }
  return { ids, matchKeys };
}

/**
 * Each bill occurrence's id with the ids it had before (keyed by pay period),
 * from a month before the oldest row to a year after `today`, so a choice saved
 * under an old id is found too.
 */
export function billAliasesOf(rawTxs: Transaction[], recurringPayments: RecurringPayment[] | undefined, paydayOfMonth: number, today: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  if (!recurringPayments?.length) return map;
  const earliest = rawTxs.reduce((min, t) => (t.date < min ? t.date : min), today);
  const from = parseDateStr(earliest);
  from.setMonth(from.getMonth() - 1);
  const now = parseDateStr(today);
  const to = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
  for (const b of getRecurringInRange(recurringPayments, from, to, paydayOfMonth)) if (b.aliases) map.set(b.id, b.aliases);
  return map;
}

export type NewTransaction = Omit<Transaction, "id" | "source" | "categorySource">;

interface TxData {
  rawTxs: Transaction[];
  coverage: StatementCoverage[];
  /** Each statement file's dates, by file id. */
  fileSpans: Record<string, FileSpan>;
  /** Money exchanged out of a currency, from every statement (copies included; exchangedOut counts each once). */
  exchanges: CurrencyExchange[];
  overrides: Overrides;
  excludedIds: string[];
}

// Bump when the parser's output changes so stale entries are re-parsed once.
// v2: parser no longer strips self-transfers / savings-vault mirrors.
// v3: Revolut parser keeps PENDING rows.
// v4: source "revolut" → "statement"; amounts like "1,234.56" parse correctly.
// v6: fees counted, refund rows kept, renamed/re-amounted duplicates matched,
//     reverted payments cancel pending copies, vault moves paired, and each
//     entry stores { transactions, cancelled, coverage } instead of a bare list.
//     (v5 was used briefly with a different entry shape, so it's skipped.)
// v7: ATM withdrawals counted; match keys stored as text instead of a hash.
// v8: entries also list currency exchanges (shown as a note, never counted).
// v9: other banks' files: one date order per file, currency from the amount
//     heading or symbol, quoted line breaks kept (ids unchanged).
// v10: money taken back out of a savings vault kept (as Savings coming back);
//      more date formats and bracketed/trailing-minus amounts read; coverage
//      balances taken by settlement time (existing ids unchanged).
// v11: same entries, stored gzip-compressed (see packJson); a v10 file's
//      entries simply miss once and are parsed again.
// v12: payments from another bank (top-ups named "Payment from …") are read
//      (existing ids unchanged).
const CACHE_VERSION = "v12";

/**
 * A cached entry, if it has the shape this version expects. The cache only
 * saves time, so anything else is read again from the statement rather than
 * trusted: a bad cache entry must never stop the transactions loading.
 */
export function fromCache(entry: unknown): ParsedFile | null {
  if (!entry || typeof entry !== "object" || !Array.isArray((entry as ParsedFile).transactions)) return null;
  const { transactions, cancelled, coverage, exchanges } = entry as Partial<ParsedFile>;
  return {
    transactions: transactions as Transaction[],
    cancelled: Array.isArray(cancelled) ? cancelled : [],
    coverage: Array.isArray(coverage) ? coverage : [],
    exchanges: Array.isArray(exchanges) ? exchanges : [],
  };
}

/** The whole cache, if it is an object of entries; anything else starts it over. */
function asParseCache(stored: unknown): ParseCache {
  return stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as ParseCache) : {};
}

function cacheKey(f: { id: string; size?: string }): string {
  return `${f.id}:${f.size ?? "0"}:${CACHE_VERSION}`;
}

/** Statement downloads running at once: enough to be quick, few enough not to swamp Drive or a phone. */
const MAX_DOWNLOADS = 5;

/** Like Promise.all over `items`, with at most `limit` running at once; results keep the items' order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return results;
}

const NO_ROWS: Transaction[] = [];
const NO_COVERAGE: StatementCoverage[] = [];
const NO_SPANS: Record<string, FileSpan> = {};
const NO_EXCHANGES: CurrencyExchange[] = [];

/** A set of rows' saved choices, for an exact undo (see snapshotChoices). */
export type ChoicesSnapshot = { ids: string[]; overrides: Record<string, Category | null>; excluded: string[] };

const without = <T,>(record: Record<string, T>, ids: Set<string>) =>
  Object.fromEntries(Object.entries(record).filter(([id]) => !ids.has(id)));

// Reads everything that makes up the transaction list (manual entries, category
// overrides, exclusions, CSV files + the parse cache) and returns the merged raw
// set. Throws on failure so the query surfaces the error (incl. DriveAuthError).
async function loadTxData(accessToken: string, structure: DriveStructure): Promise<TxData> {
  const { fileIds } = structure;
  const [manualTxs, overrides, excludedIds, csvFiles, cache] = await Promise.all([
    readAppFile<Transaction[]>(accessToken, fileIds.manualTransactions, []),
    readAppFile<Overrides>(accessToken, fileIds.categoryOverrides, {}),
    readAppFile<string[]>(accessToken, fileIds.excludedTransactions, []),
    listStatementFiles(accessToken, structure),
    // Parse cache, keyed by fileId:size so unchanged files aren't re-parsed.
    // Stored compressed; an older plain file reads too (its keys just miss).
    readAppFile<unknown>(accessToken, fileIds.parseCache).then((stored) => unpackJson<ParseCache>(stored)).then(asParseCache).catch((err): ParseCache => {
      if (err instanceof DriveAuthError) throw err; // don't swallow auth errors
      return {}; // Cache file unreadable/corrupt — start fresh, rebuilt below.
    }),
  ]);

  const liveKeys = csvFiles.map(cacheKey);
  const cachedFiles = liveKeys.map((key) => fromCache(cache[key]));
  // Files not in the cache are downloaded a few at a time, not all at once.
  const parsed = await mapLimit(csvFiles, MAX_DOWNLOADS, async (f, i): Promise<ParsedFile> => {
    const cached = cachedFiles[i];
    if (cached) return cached;
    const { transactions, cancelled = [], coverage = [], exchanges = [] } = parseCSV(await readFile(accessToken, f.id));
    return { transactions, cancelled, coverage, exchanges };
  });
  const nextCache: ParseCache = Object.fromEntries(liveKeys.map((key, i) => [key, parsed[i]]));
  // Rewrite when a file was parsed fresh or a deleted file's entry was dropped.
  const cacheChanged = cachedFiles.some((c) => !c) || Object.keys(cache).length !== liveKeys.length;
  if (cacheChanged) {
    // Compressed: this is the biggest app file and only Monera reads it.
    packJson(nextCache).then((text) => writeFile(accessToken, fileIds.parseCache, text)).catch(() => {
      // Non-fatal: worst case we re-parse next time.
    });
  }

  // Older manual entries stored a currency symbol ("€"); everything uses ISO codes now.
  const manual = manualTxs.map((t) => ({ ...t, currency: currencyCode(t.currency) }));
  const rawTxs = mergeTransactions(parsed.flatMap((p) => p.transactions), manual, parsed.flatMap((p) => p.cancelled));

  // Overrides for transactions that aren't loaded (a removed statement) are kept
  // on purpose: adding that statement again brings its categories back.
  const fileSpans = Object.fromEntries(csvFiles.map((f, i): [string, FileSpan] => {
    const dates = parsed[i].transactions.map((t) => t.date).sort();
    const rows = parsed[i].transactions.map((t) => ({ id: t.id, matchKey: t.matchKey, currency: t.currency }));
    return [f.id, { coverage: parsed[i].coverage, first: dates[0] ?? null, last: dates[dates.length - 1] ?? null, rows }];
  }));
  return { rawTxs, coverage: parsed.flatMap((p) => p.coverage), fileSpans, exchanges: parsed.flatMap((p) => p.exchanges), overrides, excludedIds };
}

export function useTransactions(
  accessToken: string | undefined,
  structure: DriveStructure | null,
  rules: CategoryRule[],
  settings: Settings,
  /** Settings were read from Drive (not the defaults): needed to move old bill choices. */
  settingsLoaded: boolean,
  /** "YYYY-MM-DD", from useToday: the app's one clock. */
  today: string,
  /** The user's name as Google has it, to tell their own money sent from another bank from pay. */
  ownName?: string | null
) {
  // Keyed by every file id too: if one changes (an app file was trashed and
  // made again), the data reloads instead of showing the old file's copy.
  const fileIdsKey = structure ? Object.values(structure.fileIds).join(",") : "";
  const queryKey = useMemo(() => ["transactions", structure?.appDataId ?? "none", fileIdsKey], [structure?.appDataId, fileIdsKey]);
  // Every Drive write goes through this one queue, so two quick changes to the
  // same file never read-modify-write over each other.
  const { afterSaves, save } = useWriteQueue<TxData>(queryKey);

  const query = useQuery({
    queryKey,
    queryFn: () => afterSaves(() => loadTxData(accessToken as string, structure as DriveStructure)),
    enabled: !!accessToken && !!structure,
    retry: (count, err) => !(err instanceof DriveAuthError) && count < 1,
  });

  const data = query.data;
  // Saving a category or leave-out keeps the rows themselves, so what is built
  // from the rows alone follows them, not every save.
  const rawTxs = data?.rawTxs;
  const { selfTransferKeywords, savingsVaultKeywords, salaryKeywords, repaymentsReduceSpending, defaultIncome, monthlyBudgets, paydayOfMonth, notPayIds, recurringPayments } = settings;
  const expectedPay = useMemo(() => expectedPayOf({ defaultIncome, monthlyBudgets }), [defaultIncome, monthlyBudgets]);
  /**
   * Applies rules and the user's own changes (category moves, leave-outs). Also
   * used for bills, which are made from Settings rather than loaded, so a bill
   * can be moved or left out for one period like any other transaction.
   */
  const applyUserChanges = useMemo(
    (): ((txs: Transaction[]) => Transaction[]) =>
      data
        ? userChangesApplier({
            rules,
            overrides: data.overrides,
            excludedIds: data.excludedIds,
            settings: { savingsVaultKeywords, repaymentsReduceSpending, salaryKeywords, paydayOfMonth, notPayIds },
            expectedPay,
          })
        : (txs) => txs,
    [data, rules, savingsVaultKeywords, repaymentsReduceSpending, salaryKeywords, paydayOfMonth, notPayIds, expectedPay]
  );

  /** The ids plus any each transaction had in other exports, so undoing a change clears it everywhere. */
  // Bills aren't in the statements, but their occurrences carry the id they had
  // before (keyed by pay period), so a choice saved under it is cleared too.
  const billAliases = useMemo(
    () => billAliasesOf(rawTxs ?? NO_ROWS, recurringPayments, paydayOfMonth, today),
    [rawTxs, recurringPayments, paydayOfMonth, today]
  );

  const withAliases = useCallback(
    (ids: string[], { bills = true } = {}): Set<string> => {
      const all = new Set(ids);
      for (const tx of rawTxs ?? NO_ROWS) if (all.has(tx.id)) tx.aliases?.forEach((id) => all.add(id));
      if (bills) for (const id of ids) billAliases.get(id)?.forEach((a) => all.add(a));
      return all;
    },
    [rawTxs, billAliases]
  );

  // Drop internal money movements (self-transfers, savings-vault mirrors) using
  // the user's configured keywords before categorizing. Money they sent
  // themselves from another bank, or already typed in, isn't counted either.
  const transactions = useMemo(
    () => (data
      ? applyUserChanges(filterInternalTransfers(withoutTypedIn(withoutOwnBankTransfers(data.rawTxs, ownName)), { selfTransferKeywords, savingsVaultKeywords }))
      : []),
    [data, applyUserChanges, selfTransferKeywords, savingsVaultKeywords, ownName]
  );

  // Every row Monera already has, before transfers or leave-outs are taken out:
  // what a new statement is checked against, so "N new" is never a row it holds.
  const knownRows = useMemo(() => knownRowsOf(rawTxs ?? NO_ROWS), [rawTxs]);

  const needsReauth = query.error instanceof DriveAuthError;
  const error =
    query.error && !needsReauth
      ? query.error instanceof Error ? query.error.message : "Failed to load transactions"
      : null;

  /**
   * Shows a change instantly, then saves it to Drive in the queue. The screen
   * keeps the optimistic copy: a save writes single files, not the whole set.
   */
  const mutate = useCallback(
    (optimistic: (d: TxData) => TxData, write: (token: string, s: DriveStructure) => Promise<unknown>, opts?: { quiet?: boolean }): Promise<void> => {
      // Without a token nothing can be written: refuse, never report "Saved".
      if (!accessToken || !structure) return refuseSaveSignedOut();
      return save(optimistic, () => write(accessToken, structure).then(() => undefined), opts);
    },
    [accessToken, structure, save]
  );

  // Bill choices saved under an occurrence's old id (keyed by pay period) are
  // moved to its id keyed by date, once per visit, with the payday in use now.
  // Left under the old id, they'd jump to another month when the payday changes.
  const rehomedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!data || !settingsLoaded || !structure || !accessToken) return;
    const visit = `${queryKey.join("/")}`;
    if (rehomedFor.current === visit) return;
    rehomedFor.current = visit;
    const moves = billIdMoves(billAliases, new Set(data.rawTxs.flatMap((t) => [t.id, ...(t.aliases ?? [])])));
    if (moves.size === 0 || !rehomeBillChoices(data.overrides, data.excludedIds, moves).changed) return;
    const overridesOf = (o: Overrides) => rehomeBillChoices(o, [], moves).overrides;
    const excludedOf = (e: string[]) => rehomeBillChoices({}, e, moves).excludedIds;
    mutate(
      (d) => ({ ...d, overrides: overridesOf(d.overrides), excludedIds: excludedOf(d.excludedIds) }),
      // Applied to Drive's latest copy; a file with nothing to move isn't written.
      (token, s) =>
        updateAppFiles(token, [
          fileChange<string[]>(s.fileIds.excludedTransactions, excludedOf),
          fileChange<Overrides>(s.fileIds.categoryOverrides, overridesOf),
        ]),
      // Not a change the user made, so a failure is silent: the old ids still
      // apply meanwhile, and the move is tried again on the next visit.
      { quiet: true }
    ).catch(() => {});
  }, [data, settingsLoaded, structure, accessToken, queryKey, billAliases, mutate]);

  /** Adds an entry typed in by the user; resolves with its id. */
  const addManualTransaction = useCallback(
    (tx: NewTransaction): Promise<string> => {
      const newTx: Transaction = {
        ...tx,
        id: generateId(`manual-${tx.date}-${tx.description}-${tx.amount}-${Date.now()}`),
        source: "manual",
        categorySource: "manual",
      };
      return mutate(
        (d) => ({ ...d, rawTxs: [newTx, ...d.rawTxs] }),
        (token, s) => updateAppFile<Transaction[]>(token, s.fileIds.manualTransactions, (all) => [newTx, ...all])
      ).then(() => newTx.id);
    },
    [mutate]
  );

  const deleteManualTransaction = useCallback(
    (txId: string) => {
      const ids = new Set([txId]);
      return mutate(
        (d) => ({
          ...d,
          rawTxs: d.rawTxs.filter((t) => t.id !== txId),
          overrides: without(d.overrides, ids),
          excludedIds: nextExcludedIds(d.excludedIds, ids, false),
        }),
        // The entry goes first: choices left for an entry that's gone are harmless.
        (token, s) =>
          updateAppFiles(token, [
            fileChange<Transaction[]>(s.fileIds.manualTransactions, (all) => all.filter((t) => t.id !== txId)),
            fileChange<Overrides>(s.fileIds.categoryOverrides, (o) => without(o, ids)),
            fileChange<string[]>(s.fileIds.excludedTransactions, (all) => nextExcludedIds(all, ids, false)),
          ])
      );
    },
    [mutate]
  );

  // Editing also clears any category override, so the new category isn't
  // silently shadowed by an old one.
  const updateManualTransaction = useCallback(
    (txId: string, updates: NewTransaction) => {
      const ids = new Set([txId]);
      const apply = (all: Transaction[]) => all.map((t) => (t.id === txId ? { ...t, ...updates } : t));
      return mutate(
        (d) => ({ ...d, rawTxs: apply(d.rawTxs), overrides: without(d.overrides, ids) }),
        (token, s) =>
          updateAppFiles(token, [
            fileChange<Transaction[]>(s.fileIds.manualTransactions, apply),
            fileChange<Overrides>(s.fileIds.categoryOverrides, (o) => without(o, ids)),
          ])
      );
    },
    [mutate]
  );

  const bulkUpdateCategory = useCallback(
    (updates: { txId: string; category: Category }[]) => {
      if (updates.length === 0) return Promise.resolve();
      const changes = Object.fromEntries(updates.map(({ txId, category }) => [txId, category]));
      return mutate(
        (d) => ({ ...d, overrides: { ...d.overrides, ...changes } }),
        (token, s) => updateAppFile<Overrides>(token, s.fileIds.categoryOverrides, (o) => ({ ...o, ...changes }))
      );
    },
    [mutate]
  );

  const updateCategory = useCallback(
    (txId: string, category: Category) => bulkUpdateCategory([{ txId, category }]),
    [bulkUpdateCategory]
  );

  const bulkExclude = useCallback(
    (ids: string[], shouldExclude: boolean) => {
      if (ids.length === 0) return Promise.resolve();
      // A bill's old id is only cleared, never saved: after a payday change it
      // can name another of its days.
      const idSet = withAliases(ids, { bills: !shouldExclude });
      // Every copy of a merged payment is listed, or it would still count.
      const apply = (all: string[]) => nextExcludedIds(all, idSet, shouldExclude);
      return mutate(
        (d) => ({ ...d, excludedIds: apply(d.excludedIds) }),
        (token, s) => updateAppFile<string[]>(token, s.fileIds.excludedTransactions, apply)
      );
    },
    [mutate, withAliases]
  );

  /**
   * The saved choices for some rows, exactly: each id's own category override
   * (or none) and every leave-out entry naming it (its aliases included). Undo
   * hands this to restoreChoices, so a row that was automatic goes back to
   * automatic rather than being pinned to the category it showed.
   */
  const snapshotChoices = useCallback(
    (ids: string[]): ChoicesSnapshot => {
      const all = withAliases(ids);
      const overrides = Object.fromEntries([...all].map((id) => [id, data?.overrides[id] ?? null]));
      const excluded = (data?.excludedIds ?? []).filter((e) =>
        e.startsWith("all:") ? e.slice(4).split("|").some((id) => all.has(id)) : all.has(e)
      );
      return { ids: [...all], overrides, excluded };
    },
    [data, withAliases]
  );

  /** Puts rows' choices back as snapshotChoices found them. */
  const restoreChoices = useCallback(
    (snap: ChoicesSnapshot) => {
      const ids = new Set(snap.ids);
      const applyOverrides = (o: Overrides) => {
        const next = { ...o };
        for (const [id, cat] of Object.entries(snap.overrides)) {
          if (cat) next[id] = cat;
          else delete next[id];
        }
        return next;
      };
      const applyExcluded = (all: string[]) => [...nextExcludedIds(all, ids, false), ...snap.excluded];
      return mutate(
        (d) => ({ ...d, overrides: applyOverrides(d.overrides), excludedIds: applyExcluded(d.excludedIds) }),
        // All or nothing (see updateAppFiles); leave-outs first, as the other undo-able saves do.
        (token, s) =>
          updateAppFiles(token, [
            fileChange<string[]>(s.fileIds.excludedTransactions, applyExcluded),
            fileChange<Overrides>(s.fileIds.categoryOverrides, applyOverrides),
          ])
      );
    },
    [mutate]
  );

  /** Back to how the statement had it: no category override, counted again. */
  const bulkResetToDefault = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return Promise.resolve();
      const idSet = withAliases(ids);
      const include = (all: string[]) => nextExcludedIds(all, idSet, false);
      return mutate(
        (d) => ({ ...d, overrides: without(d.overrides, idSet), excludedIds: include(d.excludedIds) }),
        (token, s) =>
          updateAppFiles(token, [
            fileChange<string[]>(s.fileIds.excludedTransactions, include),
            fileChange<Overrides>(s.fileIds.categoryOverrides, (o) => without(o, idSet)),
          ])
      );
    },
    [mutate, withAliases]
  );

  return {
    transactions,
    knownRows,
    /** What each statement covers, for spotting missing ones. */
    coverage: data?.coverage ?? NO_COVERAGE,
    /** Each statement file's dates, by file id, for the Statements list. */
    fileSpans: data?.fileSpans ?? NO_SPANS,
    /** Money exchanged out of a currency, for the dashboard's note. */
    exchanges: data?.exchanges ?? NO_EXCHANGES,
    applyUserChanges,
    isLoading: query.isPending,
    hasLoaded: query.isSuccess,
    error,
    needsReauth,
    refetch: query.refetch,
    addManualTransaction,
    deleteManualTransaction,
    updateManualTransaction,
    updateCategory,
    bulkUpdateCategory,
    bulkExclude,
    bulkResetToDefault,
    snapshotChoices,
    restoreChoices,
  };
}
