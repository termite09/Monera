import { useCallback, useState } from "react";
import { useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { notifyChangeNotSaved } from "@/lib/notify";

type Change<T> = { id: number; optimistic: (current: T) => T };

// Saves still on their way to Drive, across every queue in the app. While any
// are, closing or reloading the tab gets the browser's own warning: the screen
// already shows the change, but Drive doesn't have it yet.
let inFlight = 0;
const warnBeforeUnload = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = "";
};
// Errors from saves that were shown and then failed (not ones refused before
// starting, like a lapsed sign-in), so a caller can word the message itself.
const writeFailures = new WeakSet<object>();
/** Whether a rejected save was a write that failed (the screen has been put back), rather than refused up front. */
export const isWriteFailure = (err: unknown) => typeof err === "object" && err !== null && writeFailures.has(err);

/** How many saves haven't landed (or failed) yet, app-wide. */
export const savesInFlight = () => inFlight;
function trackSave(run: Promise<unknown>): void {
  inFlight += 1;
  if (inFlight === 1 && typeof window !== "undefined") window.addEventListener("beforeunload", warnBeforeUnload);
  const settle = () => {
    inFlight -= 1;
    if (inFlight === 0 && typeof window !== "undefined") window.removeEventListener("beforeunload", warnBeforeUnload);
  };
  run.then(settle, settle);
}

/**
 * The save queue behind `useWriteQueue`, kept apart from React so it can be
 * tested on its own. One per hook, shared by every key the hook goes through.
 */
export function createWriteQueue<T>() {
  let queue: Promise<void> = Promise.resolve();
  // Counts changes made on screen, so a load can tell one happened while it ran.
  let changeCount = 0;
  // The last copy Drive confirmed (read or written), and the changes shown on
  // screen on top of it that haven't landed yet. A failed save rebuilds the
  // screen from these, without the failed change.
  let confirmed: { key: string; data: T } | null = null;
  let pending: Change<T>[] = [];

  const keyOf = (queryKey: QueryKey) => JSON.stringify(queryKey);
  const rebuild = (key: string): T | undefined =>
    confirmed?.key === key ? pending.reduce((data, c) => c.optimistic(data), confirmed.data) : undefined;

  /** Wraps a query's load: reads only once pending saves have landed, and again if a change came in meanwhile. */
  async function afterSaves(queryKey: QueryKey, load: () => Promise<T>): Promise<T> {
    for (;;) {
      const seen = changeCount;
      await queue;
      const loaded = await load();
      if (changeCount === seen) {
        // Every save has finished, so this is what Drive holds.
        if (pending.length === 0) confirmed = { key: keyOf(queryKey), data: loaded };
        return loaded;
      }
    }
  }

  /** See `useWriteQueue`'s `save`. */
  function save(
    qc: QueryClient,
    queryKey: QueryKey,
    optimistic: (current: T) => T,
    write: () => Promise<T | void>,
    /** For a change the app makes by itself: a failure is put right without telling the user. */
    opts: { quiet?: boolean } = {}
  ): Promise<void> {
    const key = keyOf(queryKey);
    const id = (changeCount += 1);
    // With nothing on its way, what's on screen is Drive's copy.
    if (pending.length === 0 || confirmed?.key !== key) {
      const current = qc.getQueryData<T>(queryKey);
      confirmed = current === undefined ? null : { key, data: current };
      pending = [];
    }
    if (confirmed) pending.push({ id, optimistic });
    qc.setQueryData<T>(queryKey, (old) => (old === undefined ? old : optimistic(old)));

    const done = () => { pending = pending.filter((c) => c.id !== id); };
    const run = queue.then(write).then((written) => {
      if (confirmed?.key === key) {
        confirmed = { key, data: written !== undefined ? written : optimistic(confirmed.data) };
      }
      done();
      // Unless a newer change is still on its way, which this copy would hide.
      if (written !== undefined && changeCount === id) qc.setQueryData<T>(queryKey, written);
    });
    queue = run.catch(() => {});
    trackSave(run);
    return run.catch((err) => {
      done();
      // Show Drive's last copy plus the changes still on their way, so the
      // failed one is gone even if the re-read below fails too (offline).
      const restored = rebuild(key);
      if (restored !== undefined) qc.setQueryData<T>(queryKey, restored);
      qc.invalidateQueries({ queryKey });
      if (!opts.quiet) notifyChangeNotSaved();
      if (typeof err === "object" && err !== null) writeFailures.add(err);
      throw err;
    });
  }

  return { afterSaves, save };
}

/**
 * Saves to Drive one at a time for the query at `queryKey`, showing each change
 * on screen at once. Two quick changes never save over each other, and a load
 * never lands on top of a change made while it ran.
 */
export function useWriteQueue<T>(queryKey: QueryKey) {
  const qc = useQueryClient();
  const [q] = useState(() => createWriteQueue<T>());

  /** Wraps a query's load: reads only once pending saves have landed, and again if a change came in meanwhile. */
  const afterSaves = useCallback((load: () => Promise<T>): Promise<T> => q.afterSaves(queryKey, load), [q, queryKey]);

  /**
   * Shows a change instantly, then saves it in the queue. When `write` returns
   * what it wrote, that copy is shown once it lands, since it can hold changes
   * made on another device. If the save fails, the screen goes back to Drive's
   * last copy plus any changes still on their way, then re-reads Drive (the
   * source of truth).
   */
  const save = useCallback(
    (optimistic: (current: T) => T, write: () => Promise<T | void>, opts?: { quiet?: boolean }): Promise<void> =>
      q.save(qc, queryKey, optimistic, write, opts),
    [q, qc, queryKey]
  );

  return { afterSaves, save };
}
