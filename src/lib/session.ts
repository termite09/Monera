import { signOut } from "next-auth/react";

/**
 * Signs out and forgets what this browser kept, so the next person starts clean:
 * this tab's saved filters, the remembered Drive folder ids (their key names
 * the Google account) and the offline cache (app files only now, but older
 * versions also kept signed-in pages). `reason` shows on the sign-in page.
 */
export async function signOutAndClear(reason?: "SessionExpired" | "DriveAccess"): Promise<void> {
  try { sessionStorage.clear(); } catch { /* storage blocked — nothing to clear */ }
  try {
    Object.keys(localStorage).filter((k) => k.startsWith("monera-drive:")).forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked — nothing to clear */ }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch { /* no cache storage — nothing to clear */ }
  signOut({ redirectTo: reason ? `/login?error=${reason}` : "/login" });
}
