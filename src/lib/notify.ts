import { toast } from "sonner";

/** Tells the user a change didn't reach their Drive. The app has already put things back as they were. */
export function notifySaveFailed(): void {
  toast.error("Couldn't save to Drive. Your change was undone.", { id: "save-failed" });
}

/**
 * A change can't be saved because the Google sign-in lapsed. Refuses the save
 * (so nothing reports "Saved") and tells the user what to do.
 */
export function refuseSaveSignedOut(): Promise<never> {
  toast.error("Your Google sign-in has expired. Sign out and back in, then try again.", { id: "save-failed" });
  return Promise.reject(new Error("Not signed in to Google"));
}

/**
 * The app's one undo: a toast saying what changed, with Undo for long enough
 * to read it and reach the button. `fix` adds a second button for the one
 * follow-up the change calls for (leaving out a refund's other half).
 */
export function notifyUndo(
  message: string,
  undo: () => unknown,
  description?: string,
  fix?: { label: string; run: () => unknown }
): void {
  const undoButton = { label: "Undo", onClick: () => { undo(); } };
  toast(message, fix
    ? {
        description,
        action: { label: fix.label, onClick: () => { fix.run(); } },
        cancel: undoButton,
        duration: 8000,
        // The fix is the main choice: an outlined button, with Undo as the plain link beside it.
        classNames: {
          actionButton: "shrink-0 min-h-11 px-3 -my-2 font-medium no-underline! rounded-lg border border-background/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-background",
        },
      }
    : { description, action: undoButton, duration: 8000 });
}
