"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOutAndClear } from "@/lib/session";

interface SetupScreenProps {
  error?: string | null;
  onRetry?: () => void;
  /** The retry button's words; "Try again" unless retrying means something else. */
  retryLabel?: string;
  /** Heading and explanation shown with an error. */
  errorTitle?: string;
  errorMessage?: string;
  /**
   * The Monera folder in Drive, offered when retrying keeps failing: the user
   * can look at (or remove) a damaged file there. Never changed by Monera itself.
   */
  folderHref?: string;
}

export function SetupScreen({
  error,
  onRetry,
  retryLabel = "Try again",
  errorTitle = "Setup didn't finish",
  errorMessage = "We couldn't open your Monera folder in Google Drive. This is usually temporary, so please try again.",
  folderHref,
}: SetupScreenProps) {
  return (
    <main
      className="min-h-dvh flex flex-col items-center justify-center bg-background px-6"
      style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="w-full max-w-sm flex flex-col items-center text-center motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-3 motion-safe:duration-400">
        <p className="text-4xl text-foreground font-serif">Monera</p>

        {error ? (
          <>
            <div className="mt-8 flex flex-col items-center gap-3" role="alert">
              <span className="flex items-center justify-center size-12 rounded-full bg-destructive/10 text-destructive">
                <AlertCircle size={24} aria-hidden />
              </span>
              <h1 className="text-base font-medium text-foreground">{errorTitle}</h1>
              <p className="text-sm text-muted-foreground max-w-xs">{errorMessage}</p>
            </div>
            {onRetry && (
              <Button onClick={onRetry} className="mt-6 w-full">
                {retryLabel}
              </Button>
            )}
            {folderHref && (
              <p className="mt-5 text-xs text-muted-foreground max-w-xs">
                Still failing? A file may be damaged.{" "}
                <a href={folderHref} target="_blank" rel="noopener noreferrer" className="tap-area underline underline-offset-2 text-foreground">
                  Open your Monera folder in Drive
                </a>{" "}
                to check it, or{" "}
                <button type="button" onClick={() => signOutAndClear()} className="tap-area underline underline-offset-2 text-foreground">
                  sign out
                </button>
                .
              </p>
            )}
          </>
        ) : (
          <div className="mt-8 flex flex-col items-center gap-3" role="status">
            <Loader2 size={22} className="text-muted-foreground motion-safe:animate-spin" aria-hidden />
            <h1 className="text-base font-medium text-foreground">Getting your Monera folder ready</h1>
            <p className="text-sm text-muted-foreground max-w-xs">
              Everything Monera saves lives in one folder in your own Google Drive. This only takes a moment.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
