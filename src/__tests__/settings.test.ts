import { describe, it, expect } from "vitest";
import { migrateSettings } from "@/lib/migrateSettings";
import { DEFAULT_SETTINGS, SETTINGS_VERSION } from "@/config/constants";
import { Settings } from "@/types";

const defaults = DEFAULT_SETTINGS;

describe("migrateSettings", () => {
  it("fills in missing keys from defaults", () => {
    const loaded: Partial<Settings> = { currency: "£", paydayOfMonth: 25 };
    const { migrated } = migrateSettings(loaded, defaults);
    // Provided values are preserved (a stored symbol becomes its ISO code)
    expect(migrated.currency).toBe("GBP");
    expect(migrated.paydayOfMonth).toBe(25);
    // Missing keys come from defaults
    expect(migrated.salaryKeywords).toEqual(defaults.salaryKeywords);
    expect(migrated.defaultBudgetRule).toEqual(defaults.defaultBudgetRule);
    expect(migrated.recurringPayments).toEqual(defaults.recurringPayments);
  });

  it("stamps settingsVersion with the current version", () => {
    const loaded: Partial<Settings> = { currency: "€" };
    const { migrated } = migrateSettings(loaded, defaults);
    expect(migrated.settingsVersion).toBe(SETTINGS_VERSION);
  });

  it("marks changed=true when loaded is missing keys present in defaults", () => {
    const loaded: Partial<Settings> = { currency: "€", settingsVersion: SETTINGS_VERSION };
    const { changed } = migrateSettings(loaded, defaults);
    expect(changed).toBe(true);
  });

  it("never lowers the version of settings saved by a newer app", () => {
    const loaded: Settings = { ...defaults, settingsVersion: SETTINGS_VERSION + 1 };
    const { migrated, changed } = migrateSettings(loaded, defaults);
    expect(migrated.settingsVersion).toBe(SETTINGS_VERSION + 1);
    expect(changed).toBe(false);
  });

  it("marks changed=true when settingsVersion differs", () => {
    // Simulate a stored settings object that has all keys but an old version stamp.
    const loaded: Settings = { ...defaults, settingsVersion: 0 };
    const { changed } = migrateSettings(loaded, defaults);
    expect(changed).toBe(true);
  });

  it("marks changed=false when loaded already matches defaults and version is current", () => {
    const loaded: Settings = { ...defaults };
    const { changed } = migrateSettings(loaded, defaults);
    expect(changed).toBe(false);
  });

  it("loaded values win over defaults", () => {
    const loaded: Partial<Settings> = {
      currency: "USD",
      paydayOfMonth: 15,
      salaryKeywords: ["payroll"],
      settingsVersion: SETTINGS_VERSION,
    };
    const { migrated } = migrateSettings(loaded, defaults);
    expect(migrated.currency).toBe("USD");
    expect(migrated.paydayOfMonth).toBe(15);
    expect(migrated.salaryKeywords).toEqual(["payroll"]);
  });

  it("DEFAULT_SETTINGS includes settingsVersion set to SETTINGS_VERSION", () => {
    expect(defaults.settingsVersion).toBe(SETTINGS_VERSION);
    expect(SETTINGS_VERSION).toBe(3);
  });

  it("backfills excludedSubscriptions to [] when missing", () => {
    const { migrated, changed } = migrateSettings({} as Settings, defaults);
    expect(migrated.excludedSubscriptions).toEqual([]);
    expect(changed).toBe(true);
  });

  it("adds \"investment account\" to an existing savings list once, and respects removing it later", () => {
    const old = migrateSettings({ ...defaults, savingsVaultKeywords: ["eur savings"], settingsVersion: 2 }, defaults).migrated;
    expect(old.savingsVaultKeywords).toEqual(["eur savings", "investment account"]);
    const removed = migrateSettings({ ...defaults, savingsVaultKeywords: ["eur savings"], settingsVersion: 3 }, defaults).migrated;
    expect(removed.savingsVaultKeywords).toEqual(["eur savings"]);
  });

  it("converts a stored currency symbol to its ISO code and asks to save it", () => {
    const { migrated, changed } = migrateSettings({ ...defaults, currency: "€" }, defaults);
    expect(migrated.currency).toBe("EUR");
    expect(changed).toBe(true);
  });
});

describe("migrateSettings: nested defaults", () => {
  const withNested = { ...defaults, display: { compact: false, theme: "system" } } as unknown as Settings;

  it("fills a nested key the saved copy lacks, keeping every value the user saved", () => {
    const loaded = { ...defaults, display: { compact: true } } as unknown as Partial<Settings>;
    const { migrated, changed } = migrateSettings(loaded, withNested);
    expect((migrated as unknown as { display: object }).display).toEqual({ compact: true, theme: "system" });
    expect(changed).toBe(true);
  });

  it("never merges arrays: the user's list is taken whole, even an empty one", () => {
    const loaded = { ...defaults, savingsVaultKeywords: [], settingsVersion: SETTINGS_VERSION } as Partial<Settings>;
    expect(migrateSettings(loaded, defaults).migrated.savingsVaultKeywords).toEqual([]);
  });

  it("keeps the user's own record entries and keys the defaults don't know", () => {
    const budgets = { "2026-05": { month: "2026-05", income: 2500, budgetRule: { needs: 50, wants: 30, savings: 20 } } };
    const loaded = { ...defaults, monthlyBudgets: budgets, tourPages: { dashboard: true }, futureKey: 1 } as unknown as Partial<Settings>;
    const { migrated, changed } = migrateSettings(loaded, defaults);
    expect(migrated.monthlyBudgets).toEqual(budgets);
    expect(migrated.tourPages).toEqual({ dashboard: true });
    expect((migrated as unknown as { futureKey: number }).futureKey).toBe(1);
    expect(changed).toBe(false);
  });

  it("never overwrites a user value with a default, null included", () => {
    const loaded = { ...defaults, defaultBudgetRule: { needs: 50, wants: 30, savings: 20 }, excludedSubscriptions: null } as unknown as Partial<Settings>;
    const { migrated } = migrateSettings(loaded, defaults);
    expect(migrated.defaultBudgetRule).toEqual({ needs: 50, wants: 30, savings: 20 });
    expect(migrated.excludedSubscriptions).toBeNull();
  });

  it("reads a file with no object in it as empty settings", () => {
    const { migrated } = migrateSettings(null as unknown as Partial<Settings>, defaults);
    expect(migrated.paydayOfMonth).toBe(defaults.paydayOfMonth);
  });

  it("withDefaults returns the very same object when nothing is missing", async () => {
    const { withDefaults } = await import("@/lib/migrateSettings");
    const loaded = { a: { b: 1 }, list: [1] };
    expect(withDefaults(loaded, { a: { b: 2 }, list: [2, 3] })).toEqual({ value: loaded, filled: false });
    expect(withDefaults(loaded, { a: { b: 2 }, list: [] }).value).toBe(loaded);
  });
});
