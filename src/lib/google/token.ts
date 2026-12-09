/**
 * Keeping the Google access token fresh on the server (used by the Auth.js jwt
 * callback). Only Google saying the sign-in is over ends the session; a network
 * blip or a Google outage keeps the old token and tries again next time.
 */

export interface GoogleToken {
  accessToken?: string;
  refreshToken?: string;
  /** Seconds since epoch. */
  expiresAt?: number;
  error?: string;
  /** The last renewal couldn't reach Google (network, outage): kept, tried again next time. */
  renewFailed?: boolean;
  [key: string]: unknown;
}

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REFRESH_TIMEOUT_MS = 10_000;
// Renewed 5 minutes early: the browser only fetches the session every 4 minutes
// (see the (auth) layout), so a shorter margin would leave it holding an
// expired token.
const RENEW_EARLY_MS = 5 * 60_000;

export const REFRESH_ERROR = "RefreshAccessTokenError";

/** Returns the token as it should be stored: unchanged, renewed, or marked as signed out. */
export async function refreshGoogleToken(
  token: GoogleToken,
  opts: { clientId: string; clientSecret: string; now?: number; fetch?: typeof fetch }
): Promise<GoogleToken> {
  const now = opts.now ?? Date.now();
  if (token.expiresAt && now < token.expiresAt * 1000 - RENEW_EARLY_MS) return token;

  // Without a refresh token the sign-in can't be renewed.
  if (!token.refreshToken) return { ...withoutError(token), error: REFRESH_ERROR };

  let res: Response;
  let body: { access_token?: string; expires_in?: number; refresh_token?: string; error?: string } | null;
  try {
    res = await (opts.fetch ?? fetch)(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: opts.clientId,
        client_secret: opts.clientSecret,
        grant_type: "refresh_token",
        refresh_token: token.refreshToken,
      }),
      signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
    });
    body = await res.json().catch(() => null);
  } catch {
    // Network error or timeout: keep the old token and try again next time.
    return { ...withoutError(token), renewFailed: true };
  }

  if (res.ok && body?.access_token) {
    const next: GoogleToken = {
      ...token,
      accessToken: body.access_token,
      expiresAt: Math.floor(now / 1000) + (body.expires_in ?? 3600),
    };
    if (body.refresh_token) next.refreshToken = body.refresh_token;
    return withoutError(next);
  }

  // Google refused the refresh token (revoked, expired, password changed).
  if (body?.error === "invalid_grant") return { ...withoutError(token), error: REFRESH_ERROR };

  // Anything else (5xx, rate limit, odd reply) is likely brief.
  return { ...withoutError(token), renewFailed: true };
}

function withoutError(token: GoogleToken): GoogleToken {
  const rest = { ...token };
  delete rest.error;
  delete rest.renewFailed;
  return rest;
}

/**
 * How long the browser waits before asking for a fresh token again while
 * Google can't be reached: 15s, 30s, 1 min, 2 min, then every 5 minutes.
 */
export function unreachableRetryDelayMs(attempt: number): number {
  return Math.min(5 * 60_000, 15_000 * 2 ** Math.max(0, attempt - 1));
}

export const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";

/** Whether Google granted Monera's Drive permission (`scope` is Google's space-separated list). */
export function hasDriveScope(scope: unknown): boolean {
  return typeof scope === "string" && scope.split(/\s+/).includes(DRIVE_FILE_SCOPE);
}
