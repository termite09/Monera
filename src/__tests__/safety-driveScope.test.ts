import { describe, it, expect, vi, afterEach } from "vitest";
import { hasDriveScope } from "@/lib/google/token";
import { isMissingScope, listFiles } from "@/lib/google/drive";
import { DriveScopeError } from "@/lib/errors";

const scopeRefusal = () =>
  new Response(JSON.stringify({ error: { code: 403, message: "Request had insufficient authentication scopes.", errors: [{ reason: "insufficientPermissions" }], status: "PERMISSION_DENIED" } }), { status: 403 });

afterEach(() => vi.unstubAllGlobals());

describe("hasDriveScope", () => {
  it("is true only when Google granted the drive.file permission", () => {
    expect(hasDriveScope("openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/drive.file")).toBe(true);
    expect(hasDriveScope("openid https://www.googleapis.com/auth/userinfo.email")).toBe(false);
    expect(hasDriveScope(undefined)).toBe(false);
  });
});

describe("a login without the Drive permission", () => {
  it("is recognised from Drive's 403, and other 403s are not", async () => {
    expect(await isMissingScope(scopeRefusal())).toBe(true);
    const full = new Response(JSON.stringify({ error: { code: 403, errors: [{ reason: "storageQuotaExceeded" }] } }), { status: 403 });
    expect(await isMissingScope(full)).toBe(false);
    // The same reason word, but about one file rather than the login's permissions.
    const oneFile = new Response(JSON.stringify({ error: { code: 403, message: "The user does not have sufficient permissions for this file.", errors: [{ reason: "insufficientPermissions" }] } }), { status: 403 });
    expect(await isMissingScope(oneFile)).toBe(false);
    expect(await isMissingScope(new Response("{}", { status: 200 }))).toBe(false);
  });

  it("makes Drive calls fail with DriveScopeError, so the app asks to sign in again", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => scopeRefusal()));
    await expect(listFiles("token", "name='Monera'")).rejects.toBeInstanceOf(DriveScopeError);
  });
});
