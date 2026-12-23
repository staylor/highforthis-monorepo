import { createHash } from 'node:crypto';

import { makePicture } from '#/lib/pictures.ts';
import { turns } from '#/lib/turns.ts';
import { ALLOWED_IMAGE_WIDTHS, uploadsBase, youtubeWidths } from '#/ui/public/media.ts';

// Serves the site's pictures from its own origin. The CMS's crops are sent as they're stored.
// YouTube thumbnails and Apple Music artwork are made into smaller WebP first. Serving the images
// from the same origin lets LCP images avoid cross-origin TLS handshakes, short upstream TTLs, and
// oversized/legacy JPEG/PNG payloads.

const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_UPSTREAM_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
// A channel can replace a video's thumbnail without changing the video ID or file name.
const THUMBNAIL_TTL_SECONDS = 24 * 60 * 60;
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

const cache = new Map<string, StoredPicture & { expiresAt: number }>();
const pending = new Map<string, Promise<StoredPicture | null>>();
let cachedBytes = 0;

const YT_PATH = /^\/img\/yt\/([A-Za-z0-9_-]{11})\/([a-z]+)\/([1-9]\d*)\.webp$/;
// Apple sends the size in the file's name, so that has to be the width asked for
const AM_PATH =
  /^\/img\/am\/(is[1-5]-ssl)\/([1-9]\d*)\/(image\/thumb\/(?:[A-Za-z0-9_.,%-]+\/)*\2x\2(?!\d)[A-Za-z0-9_.,%-]*\.webp)$/;
// The Apple Watch app asks for JPEGs, since a watch can't decode WebP or AVIF
const JPEG_PATH = /^\/img\/jpeg\/([1-9]\d*)\/(.+)$/;
const CROP_PATH = /^\/img\/u\/(.+\.(?:webp|avif))$/i;
const CROP_TYPES = new Set(['image/webp', 'image/avif']);

export type ImageTarget =
  | { kind: 'yt'; id: string; variant: string; width: number }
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
  return target && (target.kind === 'yt' || ALLOWED_IMAGE_WIDTHS.has(target.width)) ? target : null;
}

function matchTarget(pathname: string): ImageTarget | null {
  const yt = YT_PATH.exec(pathname);
  if (yt) {
    const [, id, variant, width] = yt;
    return youtubeWidths.get(variant)?.includes(Number(width))
      ? { kind: 'yt', id, variant, width: Number(width) }
      : null;
  }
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

function upstreamUrls(target: ImageTarget): string[] {
  if (target.kind === 'yt') {
    const variants =
      target.variant === 'upright'
        ? ['maxresdefault', 'sddefault', 'hqdefault', 'mqdefault']
        : [target.variant];
    return variants.flatMap((variant) => [
      `https://i.ytimg.com/vi_webp/${target.id}/${variant}.webp`,
      `https://i.ytimg.com/vi/${target.id}/${variant}.jpg`,
    ]);
  }
  if (target.kind === 'am') {
    return [`https://${target.host}.mzstatic.com/${target.path}`];
  }
  const url = bucketUrl(target.path);
  return url ? [url] : [];
}

function cacheKey(target: ImageTarget | { kind: 'crop'; path: string }): string {
  return createHash('sha256').update(JSON.stringify(target)).digest('base64url');
}

export function imageCacheControl(target: ImageTarget) {
  return target.kind === 'yt'
    ? `public, max-age=${THUMBNAIL_TTL_SECONDS}`
    : IMMUTABLE_CACHE_CONTROL;
}

function remember(key: string, picture: StoredPicture, ttlSeconds?: number) {
  const { bytes } = picture;
  if (bytes.byteLength > MAX_CACHE_BYTES) return;
  for (const [oldest, entry] of cache) {
    if (cachedBytes + bytes.byteLength <= MAX_CACHE_BYTES) break;
    cachedBytes -= entry.bytes.byteLength;
    cache.delete(oldest);
  }
  const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : Infinity;
  cache.set(key, { ...picture, expiresAt });
  cachedBytes += bytes.byteLength;
}

function getCached(key: string): StoredPicture | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  cache.delete(key);
  if (entry.expiresAt <= Date.now()) {
    cachedBytes -= entry.bytes.byteLength;
    return undefined;
  }
  cache.set(key, entry);
  return { bytes: entry.bytes, type: entry.type };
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
  const urls = upstreamUrls(target);
  if (urls.length === 0) return null;

  let source: Uint8Array | null = null;
  for (const url of urls) {
    source = await fetchImageBytes(url, target.kind);
    if (source) break;
  }
  if (!source) return null;

  const { width } = target;
  // Narrower than 9:16 by a hair, which leaves out the edge of YouTube's blurred sides
  const height = target.kind === 'yt' && target.variant === 'upright' ? (width * 9) / 5 : undefined;
  const bytes = await makePicture('resize', source, { width, height }, target.kind === 'jpeg');
  return { bytes, type: target.kind === 'jpeg' ? 'image/jpeg' : 'image/webp' };
}

/** Fetches, resizes and encodes an allowlisted image, deduplicating concurrent requests. */
export async function renderOptimizedImage(target: ImageTarget): Promise<Uint8Array | null> {
  const key = cacheKey(target);
  const hit = getCached(key);
  if (hit) return hit.bytes;

  let inflight = pending.get(key);
  if (!inflight) {
    const original = upstreamUrls(target).at(-1);
    if (original && pending.size >= MAX_PENDING) throw new UseOriginal(original);
    const ttl = target.kind === 'yt' ? THUMBNAIL_TTL_SECONDS : undefined;
    inflight = optimizing
      .take(() => optimizeTarget(target))
      .then((picture) => {
        if (picture) remember(key, picture, ttl);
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
