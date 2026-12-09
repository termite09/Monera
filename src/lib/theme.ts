/**
 * Light or dark, kept on this device only (it's a display choice, not data, so
 * it never goes to Drive). "system" follows the device's setting live.
 */
export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "monera-theme";

export function readThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

function systemIsDark(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The theme a choice comes to on this device right now. */
export function resolveTheme(choice: ThemeChoice, dark = systemIsDark()): "light" | "dark" {
  return choice === "system" ? (dark ? "dark" : "light") : choice;
}

export function applyTheme(choice: ThemeChoice): void {
  document.documentElement.dataset.theme = resolveTheme(choice);
}

export function saveThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch { /* storage blocked: applies for this visit only */ }
  applyTheme(choice);
  window.dispatchEvent(new Event("monera-theme"));
}

/**
 * Runs in the page head before anything paints, so a dark page never flashes
 * light. Kept tiny and self-contained (it can't import anything).
 */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}");var d=c==="dark"||(c!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}})()`;
