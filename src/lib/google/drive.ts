import { DriveFile } from "@/types";
import { DriveAuthError, DriveScopeError } from "@/lib/errors";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRIES = 4;
// Server errors are usually brief; one retry covers a blip without making a
// real outage take long to show.
const SERVER_ERROR_RETRIES = 1;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Drive signals rate limiting with 429, or with 403 and a "...RateLimitExceeded" reason. */
async function isRateLimited(response: Response): Promise<boolean> {
  if (response.status === 429) return true;
  if (response.status !== 403) return false;
  const body = await response.clone().json().catch(() => null);
  return /ratelimitexceeded/i.test(JSON.stringify(body?.error?.errors ?? []));
}

/**
 * Drive's 403 for a token Google issued without the Drive permission. Matched on
 * Google's scope wording only: "insufficientPermissions" alone can also mean the
 * account can't change one particular file.
 */
export async function isMissingScope(response: Response): Promise<boolean> {
  if (response.status !== 403) return false;
  const body = await response.clone().json().catch(() => null);
  return /ACCESS_TOKEN_SCOPE_INSUFFICIENT|insufficient authentication scopes/i.test(JSON.stringify(body?.error ?? {}));
}

async function driveRequest(
  url: string,
  accessToken: string,
  options: RequestInit = {},
  attempt = 0
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...options.headers,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 401) throw new DriveAuthError();
  if (await isMissingScope(response)) throw new DriveScopeError();

  // Back off on rate limiting, but cap retries so a sustained limit can't spin
  // forever — surface the error after a few exponential attempts instead.
  if (attempt < MAX_RETRIES && (await isRateLimited(response))) {
    await wait(1000 * 2 ** attempt); // 1s, 2s, 4s, 8s
    return driveRequest(url, accessToken, options, attempt + 1);
  }

  // A POST that failed with a server error may still have created the file or
  // folder, so only requests that are safe to repeat are retried.
  const repeatable = (options.method ?? "GET") !== "POST";
  if (response.status >= 500 && repeatable && attempt < SERVER_ERROR_RETRIES) {
    await wait(1000);
    return driveRequest(url, accessToken, options, attempt + 1);
  }

  return response;
}

/**
 * The error for a failed Drive call, with the status and Drive's reason, e.g.
 * "Drive createFile failed: 403 storageQuotaExceeded", so the message shown can
 * tell a full Drive from a passing fault.
 */
async function driveError(op: string, res: Response): Promise<Error> {
  const body = await res.clone().json().catch(() => null);
  const reason = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? res.statusText;
  return new Error(`Drive ${op} failed: ${res.status}${reason ? ` ${reason}` : ""}`);
}

/** Every file matching a Drive query, newest first, following pagination. */
export async function listFiles(
  accessToken: string,
  query: string
): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: query,
      fields: "nextPageToken,files(id,name,mimeType,createdTime,modifiedTime,size)",
      orderBy: "createdTime desc",
      pageSize: "1000",
    });
    if (pageToken) params.set("pageToken", pageToken);

    const res = await driveRequest(`${DRIVE_API}/files?${params}`, accessToken);
    if (!res.ok) throw await driveError("listFiles", res);
    const data: { files?: DriveFile[]; nextPageToken?: string } = await res.json();
    files.push(...(data.files ?? []));
    pageToken = data.nextPageToken;
  } while (pageToken);
  return files;
}

export async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: "application/vnd.google-apps.folder",
  };
  if (parentId) metadata.parents = [parentId];

  const res = await driveRequest(`${DRIVE_API}/files`, accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(metadata),
  });

  if (!res.ok) throw await driveError("createFolder", res);
  const data = await res.json();
  return data.id;
}

/**
 * Always fetched fresh: saves read a file, change it and write it back, so a
 * stale copy would overwrite changes made on another device. Loaded data is
 * cached by React Query instead.
 */
export async function readFile(accessToken: string, fileId: string): Promise<string> {
  const res = await driveRequest(
    `${DRIVE_API}/files/${fileId}?alt=media`,
    accessToken
  );
  if (!res.ok) throw await driveError("readFile", res);
  return res.text();
}

export async function writeFile(
  accessToken: string,
  fileId: string,
  content: string
): Promise<void> {
  const res = await driveRequest(
    `${UPLOAD_API}/files/${fileId}?uploadType=media`,
    accessToken,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: content,
    }
  );
  if (!res.ok) throw await driveError("writeFile", res);
}

export async function createFile(
  accessToken: string,
  name: string,
  parentId: string,
  content: string,
  mimeType = "application/json"
): Promise<string> {
  const metadata = { name, parents: [parentId], mimeType };

  const boundary = `monera_${crypto.randomUUID().replace(/-/g, "")}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${mimeType}`,
    "",
    content,
    `--${boundary}--`,
  ].join("\r\n");

  const res = await driveRequest(
    `${UPLOAD_API}/files?uploadType=multipart`,
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    }
  );

  if (!res.ok) throw await driveError("createFile", res);
  const data = await res.json();
  return data.id;
}

/**
 * Moves a file to the user's Google Drive bin rather than deleting it, so a
 * statement removed by mistake can be restored from Drive (for 30 days).
 */
export async function trashFile(accessToken: string, fileId: string): Promise<void> {
  const res = await driveRequest(`${DRIVE_API}/files/${fileId}`, accessToken, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  if (!res.ok) throw await driveError("trashFile", res);
}
