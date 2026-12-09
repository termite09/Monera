import { describe, it, expect, vi } from "vitest";
import { refreshGoogleToken, REFRESH_ERROR, unreachableRetryDelayMs } from "@/lib/google/token";

const NOW = 1_800_000_000_000;
const opts = (fetchImpl: typeof fetch) => ({ clientId: "id", clientSecret: "secret", now: NOW, fetch: fetchImpl });
const expired = { accessToken: "old", refreshToken: "r1", expiresAt: NOW / 1000 - 10, error: REFRESH_ERROR };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("refreshGoogleToken", () => {
  it("reuses a token with more than 5 minutes left, without calling Google", async () => {
    const f = vi.fn();
    const token = { accessToken: "a", refreshToken: "r", expiresAt: NOW / 1000 + 6 * 60 };
    expect(await refreshGoogleToken(token, opts(f as unknown as typeof fetch))).toBe(token);
    expect(f).not.toHaveBeenCalled();
  });

  it("renews within the last 5 minutes and clears any old error", async () => {
    const f = vi.fn(async () => json({ access_token: "new", expires_in: 3600 }));
    const next = await refreshGoogleToken({ ...expired, expiresAt: NOW / 1000 + 4 * 60 }, opts(f));
    expect(next).toMatchObject({ accessToken: "new", refreshToken: "r1", expiresAt: NOW / 1000 + 3600 });
    expect(next.error).toBeUndefined();
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("keeps a new refresh token when Google sends one", async () => {
    const f = vi.fn(async () => json({ access_token: "new", expires_in: 3600, refresh_token: "r2" }));
    expect((await refreshGoogleToken(expired, opts(f))).refreshToken).toBe("r2");
  });

  it("signs out only when Google refuses the refresh token", async () => {
    const f = vi.fn(async () => json({ error: "invalid_grant" }, 400));
    expect((await refreshGoogleToken(expired, opts(f))).error).toBe(REFRESH_ERROR);
  });

  it("signs out when there is no refresh token", async () => {
    const f = vi.fn();
    const next = await refreshGoogleToken({ accessToken: "a", expiresAt: NOW / 1000 - 1 }, opts(f as unknown as typeof fetch));
    expect(next.error).toBe(REFRESH_ERROR);
  });

  it.each([
    ["a network error", async () => { throw new TypeError("fetch failed"); }],
    ["a timeout", async () => { throw new DOMException("timed out", "TimeoutError"); }],
    ["a Google outage", async () => json({ error: "backend_error" }, 503)],
    ["an unreadable reply", async () => new Response("<html>", { status: 502 })],
  ])("keeps the old token without an error on %s", async (_, impl) => {
    const next = await refreshGoogleToken(expired, opts(vi.fn(impl) as unknown as typeof fetch));
    expect(next).toMatchObject({ accessToken: "old", refreshToken: "r1", renewFailed: true });
    expect(next.error).toBeUndefined();
  });

  it("clears the can't-reach-Google mark once a renewal works", async () => {
    const f = vi.fn(async () => json({ access_token: "new", expires_in: 3600 }));
    const next = await refreshGoogleToken({ ...expired, error: undefined, renewFailed: true }, opts(f));
    expect(next.renewFailed).toBeUndefined();
  });

  it("an invalid_grant isn't mistaken for Google being unreachable", async () => {
    const f = vi.fn(async () => json({ error: "invalid_grant" }, 400));
    const next = await refreshGoogleToken({ ...expired, renewFailed: true }, opts(f));
    expect(next.error).toBe(REFRESH_ERROR);
    expect(next.renewFailed).toBeUndefined();
  });
});

describe("unreachableRetryDelayMs", () => {
  it("waits longer each time, up to 5 minutes", () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(unreachableRetryDelayMs)).toEqual([15_000, 30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
  });
});

