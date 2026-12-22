import { createHash } from 'node:crypto';

import { turns } from '#/lib/turns.ts';
import { ALLOWED_IMAGE_WIDTHS, uploadsBase, youtubeWidths } from '#/ui/public/media.ts';

// Optimized WebP proxy for the site's own remote image origins (YouTube thumbnails, Apple Music
// artwork, and uploaded GCS media). Serving the images from the same origin lets LCP images
// avoid cross-origin TLS handshakes, short upstream TTLs, and oversized/legacy JPEG/PNG payloads.

const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_UPSTREAM_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
// A channel can replace a video's thumbnail without changing the video ID or file name.
const THUMBNAIL_TTL_SECONDS = 24 * 60 * 60;
const optimizing = turns(4);
// Twice what /posts asks for. Something that asks for more would keep readers waiting for seconds,
// so past this they get the originals.
const MAX_PENDING = 110;

const cache = new Map<string, { bytes: Uint8Array; expiresAt: number }>();
const pending = new Map<string, Promise<Uint8Array | null>>();
let cachedBytes = 0;

const YT_PATH = /^\/img\/yt\/([A-Za-z0-9_-]{11})\/([a-z]+)\/([1-9]\d*)\.webp$/;
// Apple sends the size in the file's name, so that has to be the width asked for
const AM_PATH =
  /^\/img\/am\/(is[1-5]-ssl)\/([1-9]\d*)\/(image\/thumb\/(?:[A-Za-z0-9_.,%-]+\/)*\2x\2(?!\d)[A-Za-z0-9_.,%-]*\.webp)$/;
const UPLOAD_PATH = /^\/img\/u\/([1-9]\d*)\/(.+)$/;

export type ImageTarget =
  | { kind: 'yt'; id: string; variant: string; width: number }
  | { kind: 'am'; host: string; width: number; path: string }
  | { kind: 'u'; width: number; path: string };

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
  const [, width, path] = UPLOAD_PATH.exec(pathname) ?? [];
  return path && isSafeRelativePath(path) ? { kind: 'u', width: Number(width), path } : null;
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
  const base = uploadsBase().replace(/\/+$/, '');
  if (!URL.canParse(base)) return [];
  const { protocol } = new URL(base);
  if (protocol !== 'https:' && protocol !== 'http:') return [];
  return [`${base}/${target.path}`];
}

function cacheKey(target: ImageTarget): string {
  return createHash('sha256').update(JSON.stringify(target)).digest('base64url');
}

export function imageCacheControl(target: ImageTarget) {
  return target.kind === 'yt'
    ? `public, max-age=${THUMBNAIL_TTL_SECONDS}`
    : 'public, max-age=31536000, immutable';
}

function remember(key: string, bytes: Uint8Array, target: ImageTarget) {
  if (bytes.byteLength > MAX_CACHE_BYTES) return;
  for (const [oldest, entry] of cache) {
    if (cachedBytes + bytes.byteLength <= MAX_CACHE_BYTES) break;
    cachedBytes -= entry.bytes.byteLength;
    cache.delete(oldest);
  }
  const expiresAt = target.kind === 'yt' ? Date.now() + THUMBNAIL_TTL_SECONDS * 1000 : Infinity;
  cache.set(key, { bytes, expiresAt });
  cachedBytes += bytes.byteLength;
}

function getCached(key: string): Uint8Array | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  cache.delete(key);
  if (entry.expiresAt <= Date.now()) {
    cachedBytes -= entry.bytes.byteLength;
    return undefined;
  }
  cache.set(key, entry);
  return entry.bytes;
}

/** Thrown for a picture that's too large to resize, or when too many are waiting. */
export class UseOriginal extends Error {
  constructor(readonly url: string) {
    super(`Not resizing ${url}`);
  }
}

async function fetchImageBytes(url: string, kind: ImageTarget['kind']): Promise<Uint8Array | null> {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel();
    // The media bucket can't be listed, so it answers 403 for a file it doesn't have
    if (response.status === 404 || (kind === 'u' && response.status === 403)) return null;
    throw new Error(`Upstream image ${url} returned ${response.status}`);
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/') || !response.body) {
    await response.body?.cancel();
    throw new Error(`Upstream image ${url} returned non-image content-type: ${contentType}`);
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
  return Buffer.concat(chunks, size);
}

async function optimizeTarget(target: ImageTarget): Promise<Uint8Array | null> {
  const urls = upstreamUrls(target);
  if (urls.length === 0) return null;

  let source: Uint8Array | null = null;
  for (const url of urls) {
    source = await fetchImageBytes(url, target.kind);
    if (source) break;
  }
  if (!source) return null;

  const { default: sharp } = await import('sharp');
  const { width } = target;
  // Narrower than 9:16 by a hair, which leaves out the edge of YouTube's blurred sides
  const targetHeight =
    target.kind === 'yt' && target.variant === 'upright' ? (width * 9) / 5 : undefined;
  // Uploaded originals and their WebP crops can both be animated.
  const image = sharp(source, { animated: target.kind === 'u' }).autoOrient();
  let fitWidth = width;
  let height = targetHeight;
  if (targetHeight) {
    // Keep the 5:9 crop ratio on smaller fallbacks (sddefault, hqdefault) instead of letting
    // withoutEnlargement clamp only the height and pull the blurred sides back in.
    const meta = await image.metadata();
    if (meta.width && meta.height) {
      const scale = Math.min(1, meta.width / width, meta.height / targetHeight);
      fitWidth = Math.max(1, Math.floor(width * scale));
      height = Math.max(1, Math.floor(targetHeight * scale));
    }
  }
  const encoded = await image
    .resize({ width: fitWidth, height, withoutEnlargement: true })
    .webp({ quality: 75, effort: 4 })
    .toBuffer();
  return new Uint8Array(encoded);
}

/** Fetches, resizes and encodes an allowlisted image as WebP, deduplicating concurrent requests. */
export async function renderOptimizedImage(target: ImageTarget): Promise<Uint8Array | null> {
  const key = cacheKey(target);
  const hit = getCached(key);
  if (hit) return hit;

  let inflight = pending.get(key);
  if (!inflight) {
    const original = upstreamUrls(target).at(-1);
    if (original && pending.size >= MAX_PENDING) throw new UseOriginal(original);
    inflight = optimizing
      .take(() => optimizeTarget(target))
      .then((bytes) => {
        if (bytes) remember(key, bytes, target);
        return bytes;
      })
      .finally(() => pending.delete(key));
    pending.set(key, inflight);
  }
  return inflight;
}

/**
 * Starts optimizing an LCP image during SSR when a worker slot is free, so the browser's
 * immediate image request joins it or hits memory straight away.
 */
export function warmOptimizedImage(href?: string | null) {
  if (!href || process.env.NODE_ENV === 'test' || !optimizing.free) return;
  const target = parseImagePath(href);
  if (!target) return;
  void renderOptimizedImage(target).catch(() => {});
}
