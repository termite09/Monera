import type { RefObject } from "react";
import { formatCurrency } from "@/lib/format";
import type { NeedsChoice } from "@/lib/needsChoices";
import { cn } from "@/lib/utils";

/** Setup's "Which of these are Needs?": the places most was spent, to tick the essential ones. */
export function NeedsStep({ headingRef, choices, ticked, onToggle }: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  choices: NeedsChoice[];
  /** The ticked places' keywords. */
  ticked: ReadonlySet<string>;
  onToggle: (keyword: string) => void;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-[-0.01em] text-foreground focus-visible:outline-none">Which of these are Needs?</h1>
      <p className="text-base leading-relaxed text-foreground/80">
        Tick the essentials, like groceries and bills. The rest count as Wants.
      </p>
      <fieldset className="mt-4 rounded-xl border border-border bg-card divide-y divide-border overflow-hidden">
        <legend className="sr-only">Which of these are Needs?</legend>
        {choices.map(({ keyword, name, total }) => (
          <label
            key={keyword}
            className={cn("flex items-center gap-3 px-4 py-2 min-h-12 cursor-pointer transition-colors", ticked.has(keyword) ? "bg-primary/5" : "hover:bg-secondary")}
          >
            <input type="checkbox" checked={ticked.has(keyword)} onChange={() => onToggle(keyword)} className="size-5 shrink-0 cursor-pointer accent-primary" />
            <span className="flex-1 min-w-0 wrap-break-word text-base text-foreground">{name}</span>{" "}
            <span className="text-sm text-muted-foreground font-mono tabular-nums">{formatCurrency(total)}</span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}
