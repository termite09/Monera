import { describe, it, expect } from "vitest";
import { readStatement, statementErrorMessage, StatementError } from "@/lib/statements";

const offline = "Couldn't reach Google Drive. Check your connection and try again.";

describe("statementErrorMessage", () => {
  it("keeps a message written for the user", () => {
    expect(statementErrorMessage(new StatementError("Too big"))).toBe("Too big");
  });

  it("treats Chrome and Safari fetch failures and timeouts as connection problems, not a bad file", () => {
    expect(statementErrorMessage(new TypeError("Failed to fetch"))).toBe(offline);
    expect(statementErrorMessage(new TypeError("Load failed"))).toBe(offline);
    expect(statementErrorMessage(new DOMException("signal is aborted without reason", "AbortError"))).toBe(offline);
  });

  it("says when Drive is full", () => {
    expect(statementErrorMessage(new Error("Drive createFile failed: 403 storageQuotaExceeded"))).toBe("Your Google Drive is full. Free up some space, then try again.");
    expect(statementErrorMessage(new Error("Drive createFile failed: 403 insufficientFilePermissions"))).toBe("Google Drive couldn't save this just now. Please try again.");
  });

  it("doesn't blame the file when Drive fails", () => {
    expect(statementErrorMessage(new Error("Drive createFile failed: "))).toBe("Google Drive couldn't save this just now. Please try again.");
  });

  it("blames a file that can't be read, not the connection", async () => {
    // A damaged spreadsheet makes the reader throw a TypeError, like a failed fetch.
    const broken = new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0])], "statement.xls");
    const err = await readStatement(broken).catch((e) => e);
    expect(err).toBeInstanceOf(StatementError);
    expect(statementErrorMessage(err)).not.toMatch(/connection/);
  });

  it("uses the caller's fallback for other actions", () => {
    expect(statementErrorMessage(new Error("Drive trashFile failed: "), "Couldn't remove that file.")).toBe("Couldn't remove that file.");
  });
});
