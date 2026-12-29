import { toast } from "sonner";

/** A change was refused before anything was written or shown (e.g. settings not loaded yet). */
export function notifySaveFailed(): void {
  toast.error("Couldn't save to Drive. Please try again.", { id: "save-failed" });
}

/**
 * A save failed partway or fully. The screen has gone back to Drive's last
 * copy and is re-reading it, but a change to several files may have half
 * landed, so the message doesn't claim it was all undone.
 */
export function notifyChangeNotSaved(): void {
  toast.error("Couldn't save your change to Drive. Reload to see what was saved.", { id: "save-failed" });
}

/**
 * A save to one file failed, and the screen has gone back to what's saved
 * (with anything typed put back), so it can simply be tried again. Replaces
 * the general message above, which allows for changes to several files.
 */
export function notifyOneFileNotSaved(): void {
  toast.error("Couldn't save to Drive. Try again.", { id: "save-failed" });
}

/**
 * A change can't be saved because the Google sign-in lapsed. Refuses the save
 * (so nothing reports "Saved") and tells the user what to do.
 */
export function refuseSaveSignedOut(): Promise<never> {
  toast.error("Your Google sign-in has expired. Sign out and back in, then try again.", { id: "save-failed" });
  return Promise.reject(new Error("Not signed in to Google"));
}

const SAVED = "saved";

/** A save finished, and there's nothing to undo: says what was saved, briefly. */
export function notifySaved(message: string): void {
  toast.success(message, { id: SAVED, duration: 3000 });
}

/** Clears that message once something new is being edited, so it never covers the Save bar or reads as saved. */
export function clearSaved(): void {
  toast.dismiss(SAVED);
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
  toast.success(message, fix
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
