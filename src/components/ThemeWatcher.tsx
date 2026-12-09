"use client";

import { useEffect } from "react";
import { applyTheme, readThemeChoice, THEME_KEY } from "@/lib/theme";

/** Keeps "System" in step with the device, and every open tab in step with a choice made in another. */
export function ThemeWatcher() {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const follow = () => { if (readThemeChoice() === "system") applyTheme("system"); };
    const fromOtherTab = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === null) applyTheme(readThemeChoice()); };
    follow();
    media.addEventListener("change", follow);
    window.addEventListener("storage", fromOtherTab);
    return () => {
      media.removeEventListener("change", follow);
      window.removeEventListener("storage", fromOtherTab);
    };
  }, []);
  return null;
}
