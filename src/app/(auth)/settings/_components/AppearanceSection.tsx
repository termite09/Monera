"use client";

import { useSyncExternalStore } from "react";
import { Segmented } from "@/components/ui/segmented";
import { readThemeChoice, saveThemeChoice, type ThemeChoice } from "@/lib/theme";

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** Changes from this tab (saveThemeChoice) and from other tabs (storage). */
function subscribe(onChange: () => void): () => void {
  window.addEventListener("monera-theme", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("monera-theme", onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Light or dark for this device; "System" follows the phone or computer. Applies straight away. */
export function AppearanceSection() {
  // The device's choice; the server can't see it, so it renders "System" first.
  const choice = useSyncExternalStore(subscribe, readThemeChoice, () => "system" as const);

  return (
    <section aria-labelledby="appearance" className="mt-2 pt-4 border-t border-border">
      <h2 id="appearance" className="text-sm font-semibold text-foreground">Appearance</h2>
      <p className="text-sm text-muted-foreground mt-1 max-w-[60ch]">On this device. System follows your phone or computer.</p>
      <Segmented
        items={CHOICES}
        value={choice}
        onChange={saveThemeChoice}
        label="Appearance"
        kind="radio"
        className="mt-2 inline-flex gap-0.5 p-0.5 rounded-lg bg-secondary"
        itemClassName="px-4 min-h-11 sm:min-h-8 rounded-md text-sm"
      />
    </section>
  );
}
