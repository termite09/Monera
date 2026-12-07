/**
 * Runs a save without letting a failure escape as an unhandled rejection: the
 * save queue has already told the user and put things back, so there's
 * nothing more to do here. For undo buttons and fire-and-forget handlers.
 */
export function quietly(run: () => Promise<unknown>): () => void {
  return () => {
    run().catch(() => { /* already reported by the save queue */ });
  };
}
