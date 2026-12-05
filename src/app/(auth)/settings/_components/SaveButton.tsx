import { Button } from "@/components/ui/button";
import type { SaveStatus } from "@/hooks/useSaveStatus";
import { cn } from "@/lib/utils";

/**
 * The one save button every settings form ends with. Once something has changed
 * it sticks to the bottom of the screen (above the phone menu), so a change made
 * at the top of a long form is never left unsaved by accident.
 *
 * The bar's padding and border are always there (the border just turns visible),
 * so the form doesn't shift when the first change is made. The status line is
 * always in the page, filled in when there are unsaved changes, so screen
 * readers announce it.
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
  return (
    <div
      className={cn(
        "-mx-3 px-3 py-3 rounded-xl border flex items-center gap-3 sm:gap-4 transition-colors",
        waiting
          ? "sticky z-10 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-4 justify-between sm:justify-start border-border bg-card/95 backdrop-blur-sm shadow-sm"
          : "border-transparent"
      )}
    >
      <Button
        onClick={onClick}
        disabled={disabled || status === "saving"}
        className={cn("sm:w-auto sm:px-8", waiting ? "w-auto px-8" : "w-full")}
      >
        {/* A failed save is explained by the app-wide "Couldn't save" message. */}
        {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : label}
      </Button>
      <p role="status" className={cn("order-first sm:order-none text-sm text-muted-foreground", !waiting && "sr-only")}>
        {waiting ? "Unsaved changes" : ""}
      </p>
    </div>
  );
}
