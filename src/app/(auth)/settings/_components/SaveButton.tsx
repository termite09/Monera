import { Button } from "@/components/ui/button";
import type { SaveStatus } from "@/hooks/useSaveStatus";
import { cn } from "@/lib/utils";

/**
 * The one save button every settings form ends with. Once something has changed
 * it sticks to the bottom of the screen (above the phone menu), so a change made
 * at the top of a long form is never left unsaved by accident.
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
        "flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4",
        waiting && "flex-row items-center justify-between sticky z-10 bottom-[calc(5rem+env(safe-area-inset-bottom))] lg:bottom-4 -mx-3 px-3 py-3 rounded-xl border border-border bg-card/95 backdrop-blur-sm shadow-sm"
      )}
    >
      <Button onClick={onClick} disabled={disabled || status === "saving"} className={cn("w-full sm:w-auto sm:px-8", waiting && "w-auto px-8")}>
        {/* A failed save is explained by the app-wide "Couldn't save" message. */}
        {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : label}
      </Button>
      {waiting && <p className="order-first sm:order-none text-sm text-muted-foreground" role="status">Unsaved changes</p>}
    </div>
  );
}
