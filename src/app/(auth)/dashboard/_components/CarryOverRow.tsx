import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { InfoIcon } from "@/components/ui/InfoIcon";
import { NativeSelect } from "@/components/ui/native-select";
import type { CarryOver } from "@/hooks/useCarryOver";
import { getPeriodLabel } from "@/lib/format";

/** The foot of the Safe to spend card: carrying over on or off, from which month, and the months behind it. */
export function CarryOverRow({ carry, paydayOfMonth, today, onToggle, onFrom, onMonths }: {
  carry: CarryOver;
  paydayOfMonth: number;
  today: string;
  /** Resolves once saved, or once a failed save has been put back. */
  onToggle: (on: boolean) => Promise<void>;
  onFrom: (periodKey: string) => void;
  onMonths: () => void;
}) {
  // A month picked before stays listed, though its statement may be gone since.
  const choices = carry.choices.includes(carry.from) ? carry.choices : [carry.from, ...carry.choices];
  // The box changes the moment it's clicked; the figures follow once worked out.
  const [clicked, setClicked] = useState<boolean | null>(null);
  const toggle = (on: boolean) => { setClicked(on); onToggle(on).finally(() => setClicked(null)); };
  return (
    <div className="border-t border-border px-5 md:px-6 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <span className="flex items-center gap-2">
        <label className="tap-area flex items-center gap-2 min-h-9 cursor-pointer font-medium text-foreground">
          <input type="checkbox" checked={clicked ?? carry.on} onChange={(e) => toggle(e.target.checked)} className="relative z-[1] size-4 cursor-pointer accent-primary" />
          Carry over
        </label>
        <InfoIcon content="Adds the money you had left in past months, or takes off what you overspent: what came in, minus what you spent and saved." />
      </span>
      {carry.on && (
        <>
          <label className="flex items-center gap-2 text-muted-foreground">
            since
            <NativeSelect value={carry.from} onChange={(e) => onFrom(e.target.value)} aria-label="Carry over since" className="h-9 px-2">
              {choices.map((key) => <option key={key} value={key}>{getPeriodLabel(key, paydayOfMonth, today)}</option>)}
            </NativeSelect>
          </label>
          <button type="button" onClick={onMonths} className="tap-area ml-auto inline-flex items-center gap-0.5 min-h-9 text-primary hover:underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Month by month <ChevronRight size={14} aria-hidden />
          </button>
        </>
      )}
    </div>
  );
}
