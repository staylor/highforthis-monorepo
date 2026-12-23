import { createHash } from 'node:crypto';

import { makePicture } from '#/lib/pictures.ts';
import { turns } from '#/lib/turns.ts';
import { ALLOWED_IMAGE_WIDTHS, uploadsBase } from '#/ui/public/media.ts';

// Serves the site's pictures from its own origin. The CMS's crops and video posters are sent as
// they're stored. Apple Music artwork is made into smaller WebP first. Serving the images from the
// same origin lets LCP images avoid cross-origin TLS handshakes, short upstream TTLs, and
// oversized/legacy JPEG/PNG payloads.

const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_UPSTREAM_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const optimizing = turns(4);
// Each crop can take up to 10 MiB while it downloads. Keep those reads separate from resizes.
const loadingCrops = turns(4);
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

// Apple sends the size in the file's name, so that has to be the width asked for
const AM_PATH =
  /^\/img\/am\/(is[1-5]-ssl)\/([1-9]\d*)\/(image\/thumb\/(?:[A-Za-z0-9_.,%-]+\/)*\2x\2(?!\d)[A-Za-z0-9_.,%-]*\.webp)$/;
// The Apple Watch app asks for JPEGs, since a watch can't decode WebP or AVIF
const JPEG_PATH = /^\/img\/jpeg\/([1-9]\d*)\/(.+)$/;
const CROP_PATH = /^\/img\/u\/(.+\.(?:webp|avif))$/i;
const CROP_TYPES = new Set(['image/webp', 'image/avif']);

export type ImageTarget =
  | { kind: 'am'; host: string; width: number; path: string }
  | { kind: 'jpeg'; width: number; path: string };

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

/** Parses and validates a `/img/...` pathname into a strictly allowlisted upstream target. */
export function parseImagePath(pathname: string): ImageTarget | null {
  const target = matchTarget(pathname);
  return target && ALLOWED_IMAGE_WIDTHS.has(target.width) ? target : null;
}

function matchTarget(pathname: string): ImageTarget | null {
  const am = AM_PATH.exec(pathname);
  if (am) {
    const [, host, width, path] = am;
    return isSafeRelativePath(path) ? { kind: 'am', host, width: Number(width), path } : null;
  }
  const [, width, path] = JPEG_PATH.exec(pathname) ?? [];
  return path && isSafeRelativePath(path) ? { kind: 'jpeg', width: Number(width), path } : null;
}

/** The path in the bucket of the crop a `/img/u/...` pathname names */
export function parseCropPath(pathname: string): string | null {
  const [, path] = CROP_PATH.exec(pathname) ?? [];
  return path && isSafeRelativePath(path) ? path : null;
}

function bucketUrl(path: string): string | null {
  const url = `${uploadsBase().replace(/\/+$/, '')}/${path}`;
  return /^https?:\/\//.test(url) && URL.canParse(url) ? url : null;
}

function mediaType(header: string | null): string {
  return (header ?? '').split(';', 1)[0].trim().toLowerCase();
}

const upstreamUrl = (target: ImageTarget) =>
  target.kind === 'am'
    ? `https://${target.host}.mzstatic.com/${target.path}`
    : bucketUrl(target.path);

function cacheKey(target: ImageTarget | { kind: 'crop'; path: string }): string {
  return createHash('sha256').update(JSON.stringify(target)).digest('base64url');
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

async function fetchImageBytes(url: string, kind: ImageTarget['kind']): Promise<Uint8Array | null> {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    // The media bucket can't be listed, so it answers 403 for a file it doesn't have
    if (response.status === 404 || (kind === 'jpeg' && response.status === 403)) return null;
    throw new Error(`Upstream image ${url} returned ${response.status}`);
  }
  const contentType = mediaType(response.headers.get('content-type'));
  if (!contentType.startsWith('image/') || !response.body) {
    await response.body?.cancel();
    throw new Error(`Upstream image ${url} returned non-image content-type: ${contentType}`);
  }
  return readImageBytes(response, url);
}

async function fetchCrop(url: string): Promise<StoredPicture | null> {
  const stored = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!stored.ok) {
    await stored.body?.cancel();
    // The bucket can't be listed, so it answers 403 for a file it doesn't have
    if (stored.status === 404 || stored.status === 403) return null;
    throw new Error(`The bucket answered ${stored.status}`);
  }
  const type = mediaType(stored.headers.get('content-type'));
  if (!CROP_TYPES.has(type) || !stored.body) {
    await stored.body?.cancel();
    throw new Error(`The bucket answered ${stored.status} with ${type || 'no type'}`);
  }
  return { bytes: await readImageBytes(stored, url), type };
}

/**
 * Loads a stored WebP or AVIF crop into memory, caching and deduplicating concurrent requests so
 * the upstream timeout finishes on datacenter links and never cuts off a slow client mid-stream.
 */
export async function loadCrop(path: string): Promise<StoredPicture | null> {
  const url = bucketUrl(path);
  if (!url) return null;
  const key = cacheKey({ kind: 'crop', path });
  const hit = getCached(key);
  if (hit) return hit;

  let inflight = pending.get(key);
  if (!inflight) {
    if (pending.size >= MAX_PENDING) throw new UseOriginal(url);
    inflight = loadingCrops
      .take(() => fetchCrop(url))
      .then((picture) => {
        if (picture) remember(key, picture);
        return picture;
      })
      .finally(() => pending.delete(key));
    pending.set(key, inflight);
  }
  return inflight;
}

async function optimizeTarget(target: ImageTarget): Promise<StoredPicture | null> {
  const url = upstreamUrl(target);
  const source = url && (await fetchImageBytes(url, target.kind));
  if (!source) return null;

  const { width } = target;
  const bytes = await makePicture('resize', source, { width }, target.kind === 'jpeg');
  return { bytes, type: target.kind === 'jpeg' ? 'image/jpeg' : 'image/webp' };
}

/** Fetches, resizes and encodes an allowlisted image, deduplicating concurrent requests. */
export async function renderOptimizedImage(target: ImageTarget): Promise<Uint8Array | null> {
  const key = cacheKey(target);
  const hit = getCached(key);
  if (hit) return hit.bytes;

  let inflight = pending.get(key);
  if (!inflight) {
    const original = upstreamUrl(target);
    if (original && pending.size >= MAX_PENDING) throw new UseOriginal(original);
    inflight = optimizing
      .take(() => optimizeTarget(target))
      .then((picture) => {
        if (picture) remember(key, picture);
        return picture;
      })
      .finally(() => pending.delete(key));
    pending.set(key, inflight);
  }
  return (await inflight)?.bytes ?? null;
}

/**
 * Starts loading or optimizing an LCP image during SSR, so the browser's immediate image request
 * joins it or hits memory straight away.
 */
export function warmOptimizedImage(href?: string | null) {
  if (!href || process.env.NODE_ENV === 'test') return;
  const crop = parseCropPath(href);
  if (crop) {
    if (loadingCrops.free) void loadCrop(crop).catch(() => {});
    return;
  }
  if (!optimizing.free) return;
  const target = parseImagePath(href);
  if (!target) return;
  void renderOptimizedImage(target).catch(() => {});
}
