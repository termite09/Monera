"use client";

import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import Link from "next/link";
import { Roboto } from "next/font/google";
import { AlertCircle, Loader2 } from "lucide-react";
import { LogoMark } from "@/components/LogoMark";

// Google's sign-in button guidelines ask for Roboto Medium on the button label.
const roboto = Roboto({ weight: "500", subsets: ["latin"], display: "swap" });

// Maps sign-in failure codes (from NextAuth or our auth layout) to plain English.
// Auth.js routes its own error codes here as ?error=<Type>; the default covers
// every OAuth/config code, so only our custom codes (SessionExpired, DriveAccess) need special copy.
function errorMessage(code: string): string {
  switch (code) {
    case "SessionExpired":
      return "Your session expired. Please sign in again.";
    case "DriveAccess":
      return "Monera needs access to its own files in your Google Drive. Sign in again and, on Google's screen, tick the box for Google Drive files (or choose Select all).";
    default:
      return "Sign-in didn't complete. Please try again.";
  }
}

export function LoginCard({ error }: { error?: string }) {
  // The redirect to Google can take a moment on a phone: say so, and stop a second tap.
  const [pending, setPending] = useState(false);

  // Coming back with the browser's Back button can restore this page as it was
  // left, still "Opening Google…". Start fresh instead.
  useEffect(() => {
    const reset = (e: PageTransitionEvent) => { if (e.persisted) setPending(false); };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function handleSignIn() {
    setPending(true);
    try {
      await signIn("google", { redirectTo: "/dashboard" });
    } catch {
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      {/* CSS entrance (not JS) so the card is visible in the server HTML before hydration. */}
      <div className="w-full max-w-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-500">
        <LogoMark size={52} className="mx-auto mb-4" />
        <p className="text-5xl text-foreground tracking-tight mb-2 font-serif text-center" aria-hidden>
          Monera
        </p>
        <p className="text-sm text-muted-foreground text-center mb-10">Payday budgeting for Revolut</p>

        <div className="flex flex-col gap-6 border-t border-border pt-8">
          <h1 className="text-xl font-semibold text-foreground text-center">Sign in to Monera</h1>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5">
              <AlertCircle size={15} className="shrink-0 mt-0.5 text-destructive" aria-hidden />
              <p className="text-xs text-destructive">{errorMessage(error)}</p>
            </div>
          )}

          {/* Google's standard light button: white, thin grey border, full-colour G, dark text. */}
          <button
            type="button"
            onClick={handleSignIn}
            disabled={pending}
            aria-busy={pending}
            className={`${roboto.className} w-full h-12 inline-flex items-center justify-center gap-3 rounded-lg border border-[#747775] bg-white px-3 text-sm text-[#1F1F1F] transition-colors hover:bg-[#F8F8F8] dark:border-[#8E918F] dark:bg-[#131314] dark:text-[#E3E3E3] dark:hover:bg-[#1F1F1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-80`}
          >
            {pending ? (
              <Loader2 className="size-5 motion-safe:animate-spin text-[#1F1F1F] dark:text-[#E3E3E3]" aria-hidden />
            ) : (
              <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
            )}
            {pending ? "Opening Google…" : "Continue with Google"}
          </button>

          <p className="text-xs text-center text-muted-foreground leading-relaxed">
            Google then asks to let Monera see, edit and delete only the files it creates in your Drive. Your data
            goes there, never through Monera.
          </p>

          <p className="text-xs text-center text-muted-foreground leading-loose">
            By continuing you agree to our{" "}
            <Link href="/terms" className="tap-area underline underline-offset-2 hover:text-foreground">Terms</Link>
            {" "}and{" "}
            <Link href="/privacy" className="tap-area underline underline-offset-2 hover:text-foreground">Privacy Policy</Link>
          </p>

          <Link href="/" className="tap-area self-center text-sm text-muted-foreground hover:text-foreground underline-offset-2 hover:underline">
            Back to the Monera homepage
          </Link>
        </div>
      </div>
    </div>
  );
}
