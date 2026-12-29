import { useEffect, useState } from "react";
import { clearSaved } from "@/lib/notify";
import { Button } from "@/components/ui/button";
import type { SaveStatus } from "@/hooks/useSaveStatus";
import { cn } from "@/lib/utils";

/**
 * The one save button every settings form ends with. It only shows once
 * something has changed (and for a moment after, to say "Saved"), and then it
 * sticks to the bottom of the screen (above the phone menu), so a change made at
 * the top of a long form is never left unsaved by accident.
 *
 * It stays while it has focus. The status line is always in the page, filled in when there are unsaved
 * changes, so screen readers announce it. That it saved is announced by the form's own message.
 */
export function SaveButton({ status, disabled, dirty = false, onClick, label = "Save" }: {
  status: SaveStatus;
  disabled?: boolean;
  /** Something differs from what's saved. */
  dirty?: boolean;
  onClick: () => void;
  label?: string;
}) {
  const waiting = dirty && status !== "saved";
  useEffect(() => { if (waiting) clearSaved(); }, [waiting]);
  // Kept while it has focus, so a keyboard user's focus isn't dropped when "Saved" fades.
  const [focused, setFocused] = useState(false);
  const shown = dirty || status === "saving" || status === "saved" || focused;
  return (
    <>
      <p role="status" className="sr-only">{waiting ? "Unsaved changes" : ""}</p>
      {shown && (
        <div
          className={cn(
            "-mx-3 px-3 py-3 rounded-xl flex items-center gap-3 sm:gap-4",
            waiting && "sticky z-10 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-4 justify-between sm:justify-start ring-1 ring-border bg-card/95 backdrop-blur-sm shadow-sm"
          )}
        >
          {waiting && <p aria-hidden className="sm:order-last text-sm text-muted-foreground">Unsaved changes</p>}
          <Button
            onClick={onClick}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            disabled={disabled || status === "saving"}
            className={cn("sm:w-auto sm:px-8", waiting ? "w-auto px-8" : "w-full")}
          >
            {/* A failed save is explained by the app-wide "Couldn't save" message. */}
            {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : label}
          </Button>
        </div>
      )}
    </>
  );
}
