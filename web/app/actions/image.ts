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

interface CacheEntry {
  bytes: Uint8Array;
  size: number;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<Uint8Array | null>>();
let cachedBytes = 0;

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const AM_HOST = /^is[1-5]-ssl$/;
// Apple sends the size in the file's name, so that has to be the width asked for
const AM_PATH = /^image\/thumb\/(?:[A-Za-z0-9_.,%-]+\/)*(\d+)x\1(?!\d)[A-Za-z0-9_.,%-]*\.webp$/;

export type ImageTarget =
  | { kind: 'yt'; id: string; variant: string; width: number }
  | { kind: 'am'; host: string; width: number; path: string }
  | { kind: 'u'; width: number; path: string };

function parseWidth(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const width = Number(raw);
  return ALLOWED_IMAGE_WIDTHS.has(width) ? width : null;
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function isSafeRelativePath(raw: string): boolean {
  if (!raw || raw.length > 400 || raw.includes('?') || raw.includes('#')) return false;
  try {
    return raw.split('/').every((part) => {
      const segment = decodeURIComponent(part);
      return (
        segment.length > 0 &&
        segment !== '.' &&
        segment !== '..' &&
        !segment.includes('/') &&
        !segment.includes('\\') &&
        !hasControlChar(segment)
      );
    });
  } catch {
    return false;
  }
}

/** Parses and validates a `/img/...` pathname into a strictly allowlisted upstream target. */
export function parseImagePath(pathname: string): ImageTarget | null {
  const match = /^\/img\/(yt|am|u)\/(.+)$/.exec(pathname);
  if (!match) return null;
  const [, kind, rest] = match;

  if (kind === 'yt') {
    const parts = rest.split('/');
    if (parts.length !== 3) return null;
    const [id, variant, file] = parts;
    const width = youtubeWidths.get(variant);
    if (!YT_ID.test(id) || !width || file !== `${width}.webp`) return null;
    return { kind: 'yt', id, variant, width };
  }

  if (kind === 'am') {
    const first = rest.indexOf('/');
    const second = first > 0 ? rest.indexOf('/', first + 1) : -1;
    if (first <= 0 || second <= first + 1) return null;
    const host = rest.slice(0, first);
    const width = parseWidth(rest.slice(first + 1, second));
    const path = rest.slice(second + 1);
    if (!AM_HOST.test(host) || !width || !isSafeRelativePath(path)) return null;
    if (AM_PATH.exec(path)?.[1] !== String(width)) return null;
    return { kind: 'am', host, width, path };
  }

  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const width = parseWidth(rest.slice(0, slash));
  const path = rest.slice(slash + 1);
  if (!width || !isSafeRelativePath(path)) return null;
  return { kind: 'u', width, path };
}

function upstreamUrls(target: ImageTarget): string[] {
  if (target.kind === 'yt') {
    return [
      `https://i.ytimg.com/vi_webp/${target.id}/${target.variant}.webp`,
      `https://i.ytimg.com/vi/${target.id}/${target.variant}.jpg`,
    ];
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
  const existing = cache.get(key);
  if (existing) {
    cachedBytes -= existing.size;
    cache.delete(key);
  }
  if (bytes.byteLength > MAX_CACHE_BYTES) return;
  while (cachedBytes + bytes.byteLength > MAX_CACHE_BYTES && cache.size > 0) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cachedBytes -= cache.get(oldest)!.size;
    cache.delete(oldest);
  }
  const expiresAt = target.kind === 'yt' ? Date.now() + THUMBNAIL_TTL_SECONDS * 1000 : Infinity;
  cache.set(key, { bytes, size: bytes.byteLength, expiresAt });
  cachedBytes += bytes.byteLength;
}

function getCached(key: string): Uint8Array | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  cache.delete(key);
  if (entry.expiresAt <= Date.now()) {
    cachedBytes -= entry.size;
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
  // Uploaded originals and their WebP crops can both be animated.
  const encoded = await sharp(source, { animated: target.kind === 'u' })
    .autoOrient()
    .resize({ width: target.width, withoutEnlargement: true })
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
    const run = async () => {
      try {
        const bytes = await optimizing.take(() => optimizeTarget(target));
        if (bytes) remember(key, bytes, target);
        return bytes;
      } finally {
        if (pending.get(key) === current) pending.delete(key);
      }
    };
    const current = run();
    inflight = current;
    pending.set(key, current);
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
