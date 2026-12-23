import { createHash } from 'node:crypto';

import { makePicture } from '#/lib/pictures.ts';
import { turns } from '#/lib/turns.ts';
import { ARTWORK_SIZES, uploadsBase } from '#/ui/public/media.ts';

// Serves the site's pictures from its own origin, which saves the browser a connection to where
// they are. The CMS's crops and video posters are sent as they're stored, and Apple Music's artwork
// as Apple sends it. The Apple Watch app gets a crop as a JPEG, since a watch can't decode WebP or
// AVIF.

const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_UPSTREAM_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const resizing = turns(4);
// Each picture can take up to 10 MiB while it downloads. Keep those reads separate from resizes.
const loading = turns(4);
// Twice what /posts asks for. Something that asks for more would keep readers waiting for seconds,
// so past this they get the originals.
const MAX_PENDING = 110;

export interface StoredPicture {
  bytes: Uint8Array;
  type: string;
}

const cache = new Map<string, StoredPicture>();
const pending = new Map<string, Promise<StoredPicture | null>>();
let cachedBytes = 0;

/** The only width the watch app asks for (apple/HighForThis/API/AppConfiguration.swift) */
const WATCH_WIDTH = 440;
const WATCH_PATH = /^\/img\/jpeg\/440\/(.+)$/;
// The size is in the file's name
const ARTWORK_PATH =
  /^\/img\/am\/(is[1-5]-ssl)\/(image\/thumb\/(?:[A-Za-z0-9_.,%-]+\/)*([1-9]\d*)x\3(?!\d)[A-Za-z0-9_.,%-]*\.webp)$/;
const CROP_PATH = /^\/img\/u\/(.+\.(?:webp|avif))$/i;
const CROP_TYPES = new Set(['image/webp', 'image/avif']);

function isSafeRelativePath(raw: string): boolean {
  if (raw.length > 400 || /[?#]/.test(raw)) return false;
  try {
    return raw.split('/').every((part) => {
      const segment = decodeURIComponent(part);
      // Not empty, . or .., and without a slash of either kind or a control character
      return !/^\.{0,2}$|[/\\\p{Cc}]/u.test(segment);
    });
  } catch {
    return false;
  }
}

/** The path in the bucket of the upload that a `/img/jpeg/440/...` pathname names */
export function parseWatchPath(pathname: string): string | null {
  const [, path] = WATCH_PATH.exec(pathname) ?? [];
  return path && isSafeRelativePath(path) ? path : null;
}

/** The path in the bucket of the crop a `/img/u/...` pathname names */
export function parseCropPath(pathname: string): string | null {
  const [, path] = CROP_PATH.exec(pathname) ?? [];
  return path && isSafeRelativePath(path) ? path : null;
}

/** Apple's address of the artwork that a `/img/am/...` pathname names, at a size pages ask for */
export function parseArtworkPath(pathname: string): string | null {
  const [, host, path, size] = ARTWORK_PATH.exec(pathname) ?? [];
  return path && ARTWORK_SIZES.has(Number(size)) && isSafeRelativePath(path)
    ? `https://${host}.mzstatic.com/${path}`
    : null;
}

function bucketUrl(path: string): string | null {
  const url = `${uploadsBase().replace(/\/+$/, '')}/${path}`;
  return /^https?:\/\//.test(url) && URL.canParse(url) ? url : null;
}

function mediaType(header: string | null): string {
  return (header ?? '').split(';', 1)[0].trim().toLowerCase();
}

function cacheKey(kind: 'artwork' | 'crop' | 'watch', path: string): string {
  return createHash('sha256').update(`${kind}:${path}`).digest('base64url');
}

function remember(key: string, picture: StoredPicture) {
  const { bytes } = picture;
  if (bytes.byteLength > MAX_CACHE_BYTES) return;
  for (const [oldest, entry] of cache) {
    if (cachedBytes + bytes.byteLength <= MAX_CACHE_BYTES) break;
    cachedBytes -= entry.bytes.byteLength;
    cache.delete(oldest);
  }
  cache.set(key, picture);
  cachedBytes += bytes.byteLength;
}

function getCached(key: string): StoredPicture | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  // To the end of the line for making room
  cache.delete(key);
  cache.set(key, entry);
  return entry;
}

/** Thrown for a picture that's too large to serve through here, or when too many are waiting. */
export class UseOriginal extends Error {
  constructor(readonly url: string) {
    super(`Not buffering ${url}`);
  }
}

async function readImageBytes(response: Response, url: string): Promise<Uint8Array> {
  if (!response.body) {
    throw new Error(`Upstream image ${url} returned an empty body`);
  }
  if (Number(response.headers.get('content-length')) > MAX_UPSTREAM_BYTES) {
    await response.body.cancel();
    throw new UseOriginal(url);
  }
  // Content-Length can be missing or smaller than the decoded body.
  let size = 0;
  const chunks: Uint8Array[] = [];
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > MAX_UPSTREAM_BYTES) throw new UseOriginal(url);
    chunks.push(chunk);
  }
  if (size === 0) throw new Error(`Upstream image ${url} returned an empty body`);
  return Buffer.concat(chunks, size);
}

/** A picture as it's stored in the bucket or at Apple, if its type is one that's asked for */
async function fetchStored(
  url: string,
  takes: (type: string) => boolean
): Promise<StoredPicture | null> {
  const stored = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!stored.ok) {
    await stored.body?.cancel();
    // The bucket can't be listed, so it answers 403 for a file it doesn't have
    if (stored.status === 404 || stored.status === 403) return null;
    throw new Error(`${url} answered ${stored.status}`);
  }
  const type = mediaType(stored.headers.get('content-type'));
  if (!takes(type) || !stored.body) {
    await stored.body?.cancel();
    throw new Error(`${url} answered ${stored.status} with ${type || 'no type'}`);
  }
  return { bytes: await readImageBytes(stored, url), type };
}

/** Loads a picture into memory once for everyone who asks while it loads, and keeps it there. */
async function load(
  key: string,
  url: string,
  make: () => Promise<StoredPicture | null>
): Promise<StoredPicture | null> {
  const hit = getCached(key);
  if (hit) return hit;

  let inflight = pending.get(key);
  if (!inflight) {
    if (pending.size >= MAX_PENDING) throw new UseOriginal(url);
    inflight = make()
      .then((picture) => {
        if (picture) remember(key, picture);
        return picture;
      })
      .finally(() => pending.delete(key));
    pending.set(key, inflight);
  }
  return inflight;
}

/**
 * Loads a stored WebP or AVIF crop into memory, so the upstream timeout finishes on datacenter
 * links and never cuts off a slow client mid-stream.
 */
export async function loadCrop(path: string): Promise<StoredPicture | null> {
  const url = bucketUrl(path);
  if (!url) return null;
  return load(cacheKey('crop', path), url, () =>
    loading.take(() => fetchStored(url, (type) => CROP_TYPES.has(type)))
  );
}

/** Loads Apple Music's artwork as Apple sends it. */
const loadArtwork = (url: string) =>
  load(cacheKey('artwork', url), url, () =>
    loading.take(() => fetchStored(url, (type) => type === 'image/webp'))
  );

async function makeWatchPicture(url: string): Promise<StoredPicture | null> {
  const upload = await fetchStored(url, (type) => type.startsWith('image/'));
  return (
    upload && { bytes: await makePicture('jpeg', upload.bytes, WATCH_WIDTH), type: 'image/jpeg' }
  );
}

/** Makes an upload into a JPEG for the watch app. */
export async function loadWatchPicture(path: string): Promise<StoredPicture | null> {
  const url = bucketUrl(path);
  if (!url) return null;
  return load(cacheKey('watch', path), url, () => resizing.take(() => makeWatchPicture(url)));
}

/** What loads the picture that a `/img/...` pathname names, or null when it names none of them */
export function pictureLoader(pathname: string) {
  const crop = parseCropPath(pathname);
  if (crop) return () => loadCrop(crop);
  const artwork = parseArtworkPath(pathname);
  if (artwork) return () => loadArtwork(artwork);
  const upload = parseWatchPath(pathname);
  return upload ? () => loadWatchPicture(upload) : null;
}

/**
 * Starts loading an LCP image during SSR, so the browser's immediate image request joins it
 * or hits memory straight away.
 */
export function warmPicture(href?: string | null) {
  if (!href || process.env.NODE_ENV === 'test' || !loading.free) return;
  void pictureLoader(href)?.().catch(() => {});
}
