"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { onboardedThisSession } from "@/components/onboarding/AppTour";
import { useAppData } from "@/contexts/AppDataContext";
import type { CarryOver } from "@/hooks/useCarryOver";
import { formatCurrency, formatDateRange } from "@/lib/format";
import { notifySaved } from "@/lib/notify";
import { money } from "./money";

/**
 * Asks once whether each pay period should start with what the last one left,
 * or overspent. Closing it counts as no; either way the answer can be changed
 * in Settings. It waits for the dashboard's tour, so two panels never compete.
 */
export function CarryOverPrompt({ carry }: { carry: CarryOver }) {
  const { settings, updateSettings } = useAppData();
  const [answered, setAnswered] = useState(false);
  const [justOnboarded] = useState(onboardedThisSession);
  const { lastLeft, lastRange, byHand, currentKey } = carry;

  if (settings.carryOver || justOnboarded || !settings.tourPages?.dashboard || !lastLeft) return null;

  const answer = (on: boolean) => {
    setAnswered(true);
    // The panel closes at once. If the save fails, the app says so and the question comes back next visit.
    updateSettings((s) => ({ ...s, carryOver: on ? { on, from: currentKey } : { on } }))
      .then(() => { if (on) notifySaved("Carry over is on"); }, () => {});
  };

  const over = lastLeft < 0;
  return (
    <Panel open={!answered} onClose={() => answer(false)} title={`Carry over ${formatCurrency(lastLeft)}?`}>
      <div className="flex flex-col gap-3 text-sm text-foreground/80 leading-relaxed">
        <p>
          Your last pay period, {formatDateRange(lastRange.from, lastRange.to)}, ended{" "}
          {over ? <>{money(-lastLeft)} overspent.</> : <>with {money(lastLeft)} left.</>}{" "}
          {byHand ? "You've already added that yourself, so it won't be counted again in this one."
            : over ? "Take it off what you can spend in this one?" : "Add it to what you can spend in this one?"}
        </p>
        <p className="text-muted-foreground">Monera will do this every pay period. You can change it in Settings.</p>
      </div>
      <div className="flex gap-2 mt-6">
        <Button type="button" variant="outline" className="flex-1" onClick={() => answer(false)}>No thanks</Button>
        <Button type="button" className="flex-1" onClick={() => answer(true)}>Yes, carry over</Button>
      </div>
    </Panel>
  );
}
