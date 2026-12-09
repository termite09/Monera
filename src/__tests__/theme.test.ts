import { describe, it, expect } from "vitest";
import { resolveTheme, THEME_BOOT_SCRIPT, THEME_KEY } from "@/lib/theme";

describe("resolveTheme", () => {
  it("follows the device only for System", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
  it("the boot script reads the same storage key", () => {
    expect(THEME_BOOT_SCRIPT).toContain(`"${THEME_KEY}"`);
  });
});
