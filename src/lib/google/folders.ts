import { listFiles, createFolder, createFile, readFile, writeFile } from "./drive";
import { DEFAULT_SETTINGS, DRIVE_ROOT_FOLDER, STATEMENTS_FOLDER, APP_DATA_FOLDER, DRIVE_FILES } from "@/config/constants";
import type { DriveFile } from "@/types";

export interface DriveStructure {
  rootId: string;
  statementsFolderId: string;
  appDataId: string;
  fileIds: Record<keyof typeof DRIVE_FILES, string>;
}

const FOLDER_MIME = "application/vnd.google-apps.folder";

const INITIAL_CONTENT: Record<keyof typeof DRIVE_FILES, string> = {
  manualTransactions: "[]",
  categoryOverrides: "{}",
  settings: JSON.stringify(DEFAULT_SETTINGS, null, 2),
  categoryRules: "[]",
  excludedTransactions: "[]",
  parseCache: "{}",
};

// How long to wait before listing a folder again when something seems missing.
const RECHECK_MS = 1500;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Listed = DriveFile & { modifiedTime?: string };

/** True when a file still holds what it was created with, i.e. nothing the user saved. */
export function isInitialContent(key: keyof typeof DRIVE_FILES, content: string): boolean {
  let parsed: unknown;
  try { parsed = JSON.parse(content); } catch { return false; }
  // A settings file only matters once setup is done; until then the app shows setup anyway.
  if (key === "settings") return !(parsed && typeof parsed === "object" && (parsed as { onboarded?: unknown }).onboarded === true);
  if (Array.isArray(parsed)) return parsed.length === 0;
  return !!parsed && typeof parsed === "object" && Object.keys(parsed).length === 0;
}

const newestFirst = (a: Listed, b: Listed) =>
  (b.modifiedTime ?? b.createdTime ?? "").localeCompare(a.modifiedTime ?? a.createdTime ?? "");

/**
 * The copy of an app file to use when Drive holds more than one (a listing that
 * once came back short, or two tabs setting up at once, can leave two). Never
 * decided by size, so the choice can't flip as files change:
 *  1. the copy this device already uses, if it's still there;
 *  2. a copy holding something the user saved, over one still as created;
 *  3. the most recently changed.
 * With one copy nothing is read; duplicates cost one read each.
 */
export async function pickAppFile(
  accessToken: string,
  files: Listed[],
  key: keyof typeof DRIVE_FILES,
  currentId?: string
): Promise<Listed | undefined> {
  const matches = files.filter((f) => f.name === DRIVE_FILES[key]);
  if (matches.length <= 1) return matches[0];
  const current = matches.find((f) => f.id === currentId);
  if (current) return current;
  const sorted = [...matches].sort(newestFirst);
  // A copy that can't be read fails the whole check (it's retried) rather
  // than being guessed at: a wrong guess would be kept from then on.
  const initial = await Promise.all(sorted.map(async (f) => isInitialContent(key, await readFile(accessToken, f.id))));
  return sorted.find((_, i) => !initial[i]) ?? sorted[0];
}

/** A folder by name: the one this device already uses if still listed, else the newest. */
function pickFolder(list: DriveFile[], name: string, currentId?: string): DriveFile | undefined {
  const matches = list.filter((f) => f.name === name);
  return matches.find((f) => f.id === currentId) ?? matches[0];
}

/**
 * Finds (or creates) the Monera folder, its two subfolders and the app-data
 * JSON files. Three list requests on an existing account: the root folder, its
 * subfolders, and the files in app-data. Before creating anything inside a
 * folder that already existed, it lists that folder once more, so a listing
 * that came back short can't leave real files hidden behind new ones.
 * `current` is the structure this device used last: where Drive holds more
 * than one copy, those ids are kept.
 */
export async function ensureDriveStructure(accessToken: string, current?: DriveStructure | null): Promise<DriveStructure> {
  // listFiles is ordered by createdTime desc, so [0] is the newest match — the one
  // the app has consistently read/written, where the user's data lives.
  const rootQuery = `name='${DRIVE_ROOT_FOLDER}' and mimeType='${FOLDER_MIME}' and trashed=false`;
  let roots = await listFiles(accessToken, rootQuery);
  // This device has used a Monera folder before: look once more before making a new one.
  if (roots.length === 0 && current?.rootId) {
    await wait(RECHECK_MS);
    roots = await listFiles(accessToken, rootQuery);
  }
  const rootId = pickFolder(roots, DRIVE_ROOT_FOLDER, current?.rootId)?.id ?? (await createFolder(accessToken, DRIVE_ROOT_FOLDER));

  const subfolderQuery = `'${rootId}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`;
  let subfolders = await listFiles(accessToken, subfolderQuery);
  const missingFolder = (list: DriveFile[]) => [STATEMENTS_FOLDER, APP_DATA_FOLDER].some((n) => !list.some((f) => f.name === n));
  if (roots.length > 0 && missingFolder(subfolders)) {
    await wait(RECHECK_MS);
    subfolders = await listFiles(accessToken, subfolderQuery);
  }
  const statementsFound = pickFolder(subfolders, STATEMENTS_FOLDER, current?.statementsFolderId)?.id;
  const appDataFound = pickFolder(subfolders, APP_DATA_FOLDER, current?.appDataId)?.id;
  const [statementsFolderId, appDataId] = await Promise.all([
    statementsFound ?? createFolder(accessToken, STATEMENTS_FOLDER, rootId),
    appDataFound ?? createFolder(accessToken, APP_DATA_FOLDER, rootId),
  ]);

  const keys = Object.keys(DRIVE_FILES) as (keyof typeof DRIVE_FILES)[];
  const appFilesQuery = `'${appDataId}' in parents and trashed=false`;
  let existing: Listed[] = await listFiles(accessToken, appFilesQuery);
  const missingFile = (list: DriveFile[]) => keys.some((key) => !list.some((f) => f.name === DRIVE_FILES[key]));
  // Checked again whenever app-data already existed, even if it listed empty.
  if (appDataFound && missingFile(existing)) {
    await wait(RECHECK_MS);
    existing = await listFiles(accessToken, appFilesQuery);
  }
  const ids = await Promise.all(
    keys.map(async (key) =>
      (await pickAppFile(accessToken, existing, key, current?.fileIds?.[key]))?.id ??
      createFile(accessToken, DRIVE_FILES[key], appDataId, INITIAL_CONTENT[key])
    )
  );

  return {
    rootId,
    statementsFolderId,
    appDataId,
    fileIds: Object.fromEntries(keys.map((key, i) => [key, ids[i]])) as DriveStructure["fileIds"],
  };
}

/** The statement CSVs the user has added, newest first. */
export function listStatementFiles(accessToken: string, structure: DriveStructure): Promise<DriveFile[]> {
  return listFiles(accessToken, `'${structure.statementsFolderId}' in parents and mimeType='text/csv' and trashed=false`);
}

export async function readAppFile<T>(accessToken: string, fileId: string, fallback?: T): Promise<T> {
  const content = await readFile(accessToken, fileId);
  try {
    return JSON.parse(content) as T;
  } catch {
    if (fallback !== undefined) {
      console.error(`readAppFile: malformed JSON in file ${fileId} — using fallback`);
      return fallback;
    }
    throw new Error(`readAppFile: malformed JSON in file ${fileId}`);
  }
}

export async function writeAppFile(accessToken: string, fileId: string, data: unknown): Promise<void> {
  await writeFile(accessToken, fileId, JSON.stringify(data, null, 2));
}

/**
 * Read-modify-write of one JSON file, so a change lands on what's in Drive now
 * (which may include changes from another device). Returns what was written.
 * No fallback on purpose: if the file is unreadable the write fails rather
 * than replacing it. Nothing is written when `change` returns its input.
 */
export async function updateAppFile<T>(accessToken: string, fileId: string, change: (current: T) => T): Promise<T> {
  const current = await readAppFile<T>(accessToken, fileId);
  const next = change(current);
  // A change that returns the very copy it was given changed nothing: no write.
  if (next !== current) await writeAppFile(accessToken, fileId, next);
  return next;
}
