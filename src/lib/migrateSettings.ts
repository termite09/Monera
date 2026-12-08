import { Settings } from "@/types";
import { SETTINGS_VERSION } from "@/config/constants";
import { currencyCode } from "@/lib/format";

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * `loaded` with every key it lacks taken from `defaults`, at every depth.
 * Nothing the user saved is dropped or overwritten: their value always wins
 * (null and empty ones too), keys only they have are kept, and arrays are
 * taken whole, never merged item by item. Only where both sides hold an object
 * are the two merged. `filled` says whether anything was added.
 */
export function withDefaults<T>(loaded: T, defaults: T): { value: T; filled: boolean } {
  if (!isPlainObject(loaded) || !isPlainObject(defaults)) return { value: loaded, filled: false };
  let filled = false;
  const value: Record<string, unknown> = { ...loaded };
  for (const [key, fallback] of Object.entries(defaults)) {
    if (!(key in loaded)) {
      value[key] = fallback;
      filled = true;
    } else {
      const inner = withDefaults(loaded[key], fallback);
      value[key] = inner.value;
      filled ||= inner.filled;
    }
  }
  return { value: filled ? (value as T) : loaded, filled };
}

/**
 * Merges `loaded` settings with `defaults`, filling in keys that exist in
 * `defaults` but are missing from `loaded` (nested ones too, see withDefaults),
 * converting a stored currency symbol
 * ("€") to its ISO code ("EUR"), and stamping the current `settingsVersion`.
 *
 * Returns `{ migrated, changed }` where `changed` is true when the result
 * differs from `loaded` (caller should persist the migrated value).
 */
export function migrateSettings(
  loaded: Partial<Settings>,
  defaults: Settings
): { migrated: Settings; changed: boolean } {
  // Never lowered: settings saved by a newer version keep their number, so that
  // version's own migrations don't run again when it next loads them.
  // A file holding no object at all (null, a list) reads as empty, as it always has.
  if (!isPlainObject(loaded)) loaded = {};
  const version = Math.max(loaded.settingsVersion ?? 0, SETTINGS_VERSION);
  const filled = withDefaults(loaded as Settings, defaults);
  const merged: Settings = { ...filled.value, settingsVersion: version };
  const migrated: Settings = { ...merged, currency: currencyCode(merged.currency) };
  // Version 3: money moved to an investment account is saving, not spending.
  // Added once to existing lists; if the user removes it later, it stays removed.
  if ((loaded.settingsVersion ?? 0) < 3 && loaded.savingsVaultKeywords && !loaded.savingsVaultKeywords.includes("investment account")) {
    migrated.savingsVaultKeywords = [...loaded.savingsVaultKeywords, "investment account"];
  }

  const changed =
    loaded.settingsVersion !== version ||
    migrated.currency !== loaded.currency ||
    filled.filled;

  return { migrated, changed };
}
