import { isWriteFailure } from "@/hooks/useWriteQueue";
import { notifyOneFileNotSaved } from "@/lib/notify";

/**
 * After a settings or rules save fails: these touch one file, and the screen
 * has been put back (with anything typed restored), so the message says to try
 * again. A save refused before it started (signed out, not loaded) keeps its own message.
 */
export function sayNotSaved(err: unknown): void {
  if (isWriteFailure(err)) notifyOneFileNotSaved();
}
