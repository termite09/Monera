/**
 * Large app files Monera alone reads (the parse cache) are stored gzip-compressed,
 * base64-encoded inside a small JSON envelope: `{"gzip":"H4sI..."}`. The file
 * stays JSON, so it reads and writes like every other app file, and is several
 * times smaller to download and upload.
 *
 * Where the browser has no CompressionStream, plain JSON is written instead;
 * reading accepts both, so either kind of file always loads.
 */

type Envelope = { gzip: string };

const canCompress = () => typeof CompressionStream === "function" && typeof DecompressionStream === "function";

const isEnvelope = (v: unknown): v is Envelope =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && typeof (v as Envelope).gzip === "string";

/** Far beyond any real cache (about 250 bytes a row): a file that unpacks past this is damaged or tampered with. */
export const MAX_UNPACKED_BYTES = 200 * 1024 * 1024;

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  // Read in chunks, so an oversized result is refused before it fills memory.
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Unpacked file is too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

function toBase64(bytes: Uint8Array): string {
  // In slices: spreading megabytes into one call overflows the stack.
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** `value` as the text to store: compressed in an envelope when the browser can, else plain JSON. */
export async function packJson(value: unknown): Promise<string> {
  const json = JSON.stringify(value);
  // Tiny files gain nothing, and an empty one stays "{}" (what a new file holds).
  if (!canCompress() || json.length < 1024) return json;
  try {
    const gz = await pipe(new TextEncoder().encode(json), new CompressionStream("gzip"));
    return JSON.stringify({ gzip: toBase64(gz) } satisfies Envelope);
  } catch {
    return json;
  }
}

/**
 * What packJson stored, from the file's parsed JSON: an envelope is unpacked,
 * anything else (plain JSON, an older file) is returned as it is. Throws when
 * an envelope can't be unpacked, e.g. on a browser without DecompressionStream.
 */
export async function unpackJson<T>(stored: unknown, limit = MAX_UNPACKED_BYTES): Promise<T> {
  if (!isEnvelope(stored)) return stored as T;
  if (!canCompress()) throw new Error("This browser can't read a compressed file");
  const bytes = await pipe(fromBase64(stored.gzip), new DecompressionStream("gzip"), limit);
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}
