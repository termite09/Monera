import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { refreshGoogleToken, hasDriveScope, withPicture } from "@/lib/google/token";

declare module "next-auth" {
  interface Session {
    /** The server couldn't reach Google to renew the token; it keeps trying. */
    renewFailed?: boolean;
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: "openid email profile https://www.googleapis.com/auth/drive.file",
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  ],
  callbacks: {
    // Google lets people untick the Drive box on its screen. Without it every
    // Drive call is refused, so send them back to sign in with a clear reason
    // instead of letting them into an app that can't load.
    async signIn({ account }) {
      // Only when Google says which permissions it granted (it always does).
      if (account?.provider === "google" && typeof account.scope === "string" && !hasDriveScope(account.scope)) return "/login?error=DriveAccess";
      return true;
    },
    // Access is controlled by Google itself: OAuth test users during the testing
    // phase, then anyone with a Google account once the app is published. Each
    // user's data lives in their own Drive (drive.file scope), so there is no
    // app-level allow-list — any successful Google sign-in is permitted.
    async jwt({ token, account }) {
      // Initial sign-in: persist the tokens from Google
      if (account) {
        token.accessToken = account.access_token;
        token.refreshToken = account.refresh_token;
        token.expiresAt = account.expires_at; // seconds since epoch
        // Google leaves the picture out of some accounts' sign-in: ask its profile service once.
        return withPicture(token);
      }

      // Renewed a few minutes early; only Google refusing the refresh token
      // signs the user out (see refreshGoogleToken). A session from before
      // the picture was looked up gets it here, once.
      return withPicture(await refreshGoogleToken(token, {
        clientId: process.env.GOOGLE_CLIENT_ID!,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      }));
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken as string;
      session.error = token.error as string | undefined;
      // Lets the page tell "Google can't be reached right now" from "signed out".
      session.renewFailed = token.renewFailed === true;
      return session;
    },
  },
  pages: {
    signIn: "/login",
    // Route auth errors (kind: "error", e.g. Configuration) to our login card so
    // they show the friendly banner instead of the default Auth.js error page.
    // Loop-safe: /login is outside the (auth) group and needs no session.
    error: "/login",
  },
  // Sign-out deliberately does NOT revoke the Google grant. Revoking ends the
  // grant for the whole account: signing straight back in then failed to open
  // the Monera folder, and every other device was signed out too. The cookie
  // is cleared on sign-out and lasts at most a week (below).
  session: {
    strategy: "jwt",
    // A week, renewed while in use (the page refreshes the session every few
    // minutes), so a stolen cookie can't be kept alive for long unnoticed.
    maxAge: 7 * 24 * 60 * 60,
  },
});
