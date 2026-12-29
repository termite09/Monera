import { Panel } from "@/components/ui/panel";

const CHOICES = [
  { kind: "paid-back", label: "Paid back", hint: "Their share of something you paid for. Comes off your spending." },
  { kind: "extra", label: "Extra", hint: "A gift or other money. Added on top of your pay." },
] as const;

/** Says what money from someone was: their share of something, or extra. */
export function MoneyInSheet({ open, title, current, onPick, onClose }: {
  open: boolean;
  title: string;
  current: string | null;
  onPick: (kind: "paid-back" | "extra") => void;
  onClose: () => void;
}) {
  return (
    <Panel open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-1">
        {CHOICES.map(({ kind, label, hint }) => (
          <button
            key={kind}
            type="button"
            aria-current={current === kind ? "true" : undefined}
            onClick={() => onPick(kind)}
            className="flex items-center gap-3 px-3 py-3 rounded-lg hover:bg-secondary transition-colors text-left"
          >
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground mt-0.5">{hint}</span>
            </span>
            {current === kind && <span className="text-xs text-muted-foreground">Current</span>}
          </button>
        ))}
      </div>
    </Panel>
  );
}
