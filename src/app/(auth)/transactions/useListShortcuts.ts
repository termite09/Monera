import { useEffect } from "react";

/** Keyboard: "/" jumps to the search box (`#tx-search`), Esc runs `onEscape` (clears a selection). */
export function useListShortcuts(onEscape: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open sheet or dialog already used this key (Esc closes it): leave the ticks alone.
      if (e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      // Only text entry swallows the shortcuts — a ticked checkbox keeps focus, and Esc should still clear.
      const typing = el && (
        (el instanceof HTMLInputElement && !["checkbox", "radio", "button"].includes(el.type)) ||
        el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable
      );
      if (typing) return;
      if (e.key === "/") {
        e.preventDefault();
        document.getElementById("tx-search")?.focus();
      } else if (e.key === "Escape") {
        onEscape();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onEscape]);
}
