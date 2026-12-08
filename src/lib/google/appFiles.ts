import { readAppFile, writeAppFile } from "./folders";

/** A read-modify-write of one app file, as updateAppFile does it. */
export interface AppFileChange {
  fileId: string;
  change: (current: never) => unknown;
}

/** One file's change, typed by what the file holds. */
export const fileChange = <T,>(fileId: string, change: (current: T) => T): AppFileChange => ({ fileId, change: change as (current: never) => unknown });

/**
 * Applies changes to several app files as one save: all of them, or (as far as
 * Drive lets us) none. Every file is read first, then written one after another
 * in the order given; if a write fails, the files already written, and the one
 * that failed, are put back to what was just read, and the first error is
 * thrown. So a half-applied change is not left behind on Drive while the screen
 * says it wasn't saved.
 *
 * Callers order the changes so that, if even putting back fails, what remains
 * is harmless. Like updateAppFile, a change that returns its input writes
 * nothing, and an unreadable file fails the save rather than being replaced.
 * Resolves with what each file now holds, in the order given.
 */
export async function updateAppFiles(accessToken: string, changes: AppFileChange[]): Promise<unknown[]> {
  const current = await Promise.all(changes.map((c) => readAppFile<unknown>(accessToken, c.fileId)));
  const next = changes.map((c, i) => (c.change as (v: unknown) => unknown)(current[i]));
  const touched: number[] = [];
  try {
    for (let i = 0; i < changes.length; i++) {
      if (next[i] === current[i]) continue;
      // Listed before the write: a write that timed out may still have landed.
      touched.push(i);
      await writeAppFile(accessToken, changes[i].fileId, next[i]);
    }
  } catch (err) {
    for (const i of touched.reverse()) {
      await writeAppFile(accessToken, changes[i].fileId, current[i]).catch(() => {
        // Nothing more to do here: the screen re-reads Drive after a failed save.
      });
    }
    throw err;
  }
  return next;
}
