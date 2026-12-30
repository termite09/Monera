import { NativeSelect } from "@/components/ui/native-select";
import type { CarryOver } from "@/hooks/useCarryOver";
import { getPeriodLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The month carrying over starts from: beside the box on wider screens, in Month by month on phones. */
export function CarryOverSince({ carry, paydayOfMonth, today, onFrom, label = "since", className }: {
  carry: CarryOver;
  paydayOfMonth: number;
  today: string;
  onFrom: (periodKey: string) => void;
  /** The words before the month: "since" follows on from the box, elsewhere it needs saying in full. */
  label?: string;
  className?: string;
}) {
  // A month picked before stays listed, though its statement may be gone since.
  const choices = carry.choices.includes(carry.from) ? carry.choices : [carry.from, ...carry.choices];
  return (
    <label className={cn("flex items-center gap-2 text-muted-foreground", className)}>
      {label}
      <NativeSelect value={carry.from} onChange={(e) => onFrom(e.target.value)} aria-label="Carry over since" className="h-11 sm:h-9 px-2">
        {choices.map((key) => <option key={key} value={key}>{getPeriodLabel(key, paydayOfMonth, today)}</option>)}
      </NativeSelect>
    </label>
  );
}
