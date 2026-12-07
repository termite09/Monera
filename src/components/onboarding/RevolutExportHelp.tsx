import { ChevronRight } from "lucide-react";

const STEPS = [
  "Open the Revolut app and go to the account you want.",
  "Tap the account, then open Statement.",
  "Choose Excel or CSV as the format.",
  "Pick the last 3 months, back to at least your last payday.",
  "Generate the statement and save or share the file to this device.",
  "Add it to Monera with the button above.",
];

/**
 * Plain-language guide for exporting a statement, shown wherever we ask the user
 * to upload one. Uses a native <details> disclosure so it's keyboard-accessible
 * and needs no client state.
 */
export function RevolutExportHelp({ open = false }: { open?: boolean }) {
  return (
    <details open={open} className={`group mt-2 text-muted-foreground ${open ? "text-sm" : "text-xs"}`}>
      <summary className="tap-area flex items-center gap-1 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden font-medium text-primary hover:underline rounded-sm">
        <ChevronRight size={13} className="transition-transform group-open:rotate-90" aria-hidden />
        How do I export from Revolut?
      </summary>
      <ol className="mt-2 ml-1 flex flex-col gap-1.5 list-decimal list-inside marker:text-muted-foreground">
        {STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  );
}
