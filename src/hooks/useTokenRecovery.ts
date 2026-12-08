"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import type { Session } from "next-auth";
import { DriveAuthError } from "@/lib/errors";
import { signOutAndClear } from "@/lib/session";
import { unreachableRetryDelayMs } from "@/lib/google/token";

const GOOGLE_UNREACHABLE_TOAST = "google-unreachable";

type Reload = () => Promise<{ error?: unknown } | null | undefined>;

/**
 * Drive said the token isn't valid. After sleep or in a background tab the page
 * can simply hold an old one: get a fresh one and load again once. Only no
 * fresh token, or Drive refusing again, signs out. While Google can't be
 * reached at all, says so and tries again, waiting longer each time.
 */
export function useTokenRecovery({ accessToken, sessionError, refreshSession, tokenRefused, reloads }: {
  accessToken: string | undefined;
  /** The session itself reports the sign-in can't be renewed (revoked or expired). */
  sessionError: unknown;
  refreshSession: () => Promise<Session | null>;
  /** Any load was refused for its token. */
  tokenRefused: boolean;
  /** Everything to load again with the fresh token (null for one that hasn't started yet). */
  reloads: (Reload | null)[];
}) {
  const lastRetry = useRef(0);
  // While Google can't be reached to renew the token: which attempt this is, and the next one's timer.
  const unreachable = useRef<{ attempt: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [unreachableTick, setUnreachableTick] = useState(0);
  // The token the loads use now (set after each commit), and a fresh token whose
  // reload waits until the loads have it: refetching straight after
  // refreshSession() would still send the old token, which Drive refuses.
  const liveToken = useRef(accessToken);
  const reloadWhenLive = useRef<string | null>(null);

  // Everything reloads: any of them may have been refused while the token was renewed.
  const reloadWithFreshToken = useEffectEvent(async () => {
    try {
      const results = await Promise.all(reloads.map((r) => (r ? r() : null)));
      if (results.some((r) => r?.error instanceof DriveAuthError)) signOutAndClear("SessionExpired");
    } catch {
      signOutAndClear("SessionExpired");
    }
  });
  const retryWithFreshToken = useEffectEvent(async (fromTimer = false) => {
    if (unreachable.current && !fromTimer) return; // a retry is already scheduled
    // At most one retry a minute: refusal again within it means the sign-in is over.
    if (!fromTimer && Date.now() - lastRetry.current < 60_000) return signOutAndClear("SessionExpired");
    lastRetry.current = Date.now();
    const refused = accessToken;
    // Not a sign-out: say so and try again, waiting longer each time.
    const tryAgainLater = () => {
      const attempt = (unreachable.current?.attempt ?? 0) + 1;
      toast.loading("Can't reach Google. Trying again…", { id: GOOGLE_UNREACHABLE_TOAST, duration: Infinity });
      unreachable.current = { attempt, timer: setTimeout(() => setUnreachableTick((n) => n + 1), unreachableRetryDelayMs(attempt)) };
    };
    try {
      const fresh = await refreshSession();
      // No answer at all (weak connection, server error): next-auth gives null.
      if (fresh == null) return tryAgainLater();
      if (!fresh.accessToken || fresh.error) return signOutAndClear("SessionExpired");
      // The server couldn't reach Google and still holds the same expired token.
      if (fresh.renewFailed && fresh.accessToken === refused) return tryAgainLater();
      if (unreachable.current) {
        unreachable.current = null;
        toast.dismiss(GOOGLE_UNREACHABLE_TOAST);
      }
      if (liveToken.current === fresh.accessToken) return void reloadWithFreshToken();
      reloadWhenLive.current = fresh.accessToken;
    } catch {
      signOutAndClear("SessionExpired");
    }
  });
  useEffect(() => {
    if (tokenRefused) retryWithFreshToken();
  }, [tokenRefused]);
  useEffect(() => {
    if (unreachableTick > 0) retryWithFreshToken(true);
  }, [unreachableTick]);
  // Runs after the query hooks' own effects have handed them this render's token.
  useEffect(() => {
    liveToken.current = accessToken;
    if (reloadWhenLive.current && reloadWhenLive.current === accessToken) {
      reloadWhenLive.current = null;
      reloadWithFreshToken();
    }
  }, [accessToken]);
  useEffect(() => () => {
    if (unreachable.current) clearTimeout(unreachable.current.timer);
    toast.dismiss(GOOGLE_UNREACHABLE_TOAST);
  }, []);

  // Say so on the sign-in page rather than leaving a page that can't load or save.
  useEffect(() => {
    if (sessionError) signOutAndClear("SessionExpired");
  }, [sessionError]);
}
