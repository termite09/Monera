import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** A setting on one line: its name on the left, its field on the right, and a note only when there's something to say. */
export function Field({ id, label, detail, note, error = false, children }: { id: string; label: string; detail: string; note: string | null; error?: boolean; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <div className="min-w-0">
        <Label htmlFor={id}>{label} <span className="font-normal text-muted-foreground">({detail})</span></Label>
        <p id={`${id}-note`} aria-live="polite" className={cn("text-xs", note && "mt-0.5", error ? "text-destructive" : "text-muted-foreground")}>{note}</p>
      </div>
      {children}
    </div>
  );
}
