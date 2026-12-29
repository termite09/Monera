"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { onboardedThisSession } from "@/components/onboarding/AppTour";
import { useAppData } from "@/contexts/AppDataContext";
import type { CarryOver } from "@/hooks/useCarryOver";
import { carrySetting, withOverspendAnswer } from "@/lib/carryOver";
import { formatCurrency, formatDateRange } from "@/lib/format";
import { notifySaved } from "@/lib/notify";
import { money } from "./money";

// Closed without an answer: not asked again until the app is next opened, so
// moving between pages doesn't bring it straight back.
let closedThisVisit = false;

/**
 * Carrying over's two questions: whether to do it at all, and, in a pay period
 * that starts with an overspend, whether to take it off. Only its buttons are
 * answers; closed any other way, it asks again on the next visit. It waits for
 * the dashboard's tour, so two panels never compete.
 */
export function CarryOverPrompt({ carry }: { carry: CarryOver }) {
  const { settings, updateSettings } = useAppData();
  const [closed, setClosed] = useState(closedThisVisit);
  const [justOnboarded] = useState(onboardedThisSession);
  const { question, lastLeft, lastRange, byHand, currentKey, over } = carry;

  if (justOnboarded || !settings.tourPages?.dashboard || !question) return null;

  const close = () => { closedThisVisit = true; setClosed(true); };
  const dates = formatDateRange(lastRange.from, lastRange.to);

  if (question === "overspent") {
    const amount = formatCurrency(-over);
    const answer = (value: "take-off" | "covered") => {
      setClosed(true);
      // The panel closes at once. If the save fails, the app says so and the question comes back.
      updateSettings((s) => ({ ...s, carryOver: withOverspendAnswer(s.carryOver, currentKey, value) }))
        .then(() => notifySaved(value === "covered" ? `${amount} isn't taken off` : `${amount} is taken off`), () => setClosed(false));
    };
    return (
      <Panel open={!closed} onClose={close} title={`You went ${amount} over last period`}>
        <p className="text-sm text-foreground/80 leading-relaxed">
          Take it off this one? Choose No if you covered it from savings or another account.
        </p>
        <div className="flex gap-2 mt-6">
          <Button type="button" variant="outline" className="flex-1" onClick={() => answer("covered")}>No, I covered it</Button>
          <Button type="button" className="flex-1" onClick={() => answer("take-off")}>Yes, take it off</Button>
        </div>
      </Panel>
    );
  }

  if (!lastLeft) return null;
  const answer = (on: boolean) => {
    setClosed(true);
    updateSettings((s) => {
      const next = carrySetting(s.carryOver, on ? currentKey : null);
      // Said yes knowing it was overspent, so that isn't asked again straight after.
      return { ...s, carryOver: on && lastLeft < 0 ? withOverspendAnswer(next, currentKey, "take-off") : next };
    }).then(() => { if (on) notifySaved("Carry over is on"); }, () => setClosed(false));
  };
  return (
    <Panel open={!closed} onClose={close} title={`Carry over ${formatCurrency(lastLeft)}?`}>
      <div className="flex flex-col gap-3 text-sm text-foreground/80 leading-relaxed">
        <p>
          Your last pay period, {dates}, ended{" "}
          {lastLeft < 0 ? <>{money(-lastLeft)} overspent.</> : <>with {money(lastLeft)} left.</>}{" "}
          {byHand ? "You've already added that yourself, so it won't be counted again in this one."
            : lastLeft < 0 ? "Take it off what you can spend in this one?" : "Add it to what you can spend in this one?"}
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
