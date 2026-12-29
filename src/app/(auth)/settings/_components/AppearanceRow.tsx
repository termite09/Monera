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
export function AppearanceRow() {
  // The device's choice; the server can't see it, so it renders "System" first.
  const choice = useSyncExternalStore(subscribe, readThemeChoice, () => "system" as const);

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
      <span className="text-sm font-medium text-foreground">Appearance</span>
      <Segmented
        items={CHOICES}
        value={choice}
        onChange={saveThemeChoice}
        label="Appearance"
        kind="radio"
        className="inline-flex gap-0.5 p-0.5 rounded-lg bg-secondary"
        itemClassName="px-4 min-h-11 sm:min-h-8 rounded-md text-sm"
      />
    </div>
  );
}
