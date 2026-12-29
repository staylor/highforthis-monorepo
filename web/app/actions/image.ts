import { createRedirectResponse } from 'remix/response/redirect';

import type { MapTheme } from '@highforthis/shared/map-style';
import type { PlacesMap, ShowsMapFrame } from '@highforthis/shared/shows-map';

import { logger } from '#/lib/logger.ts';
import { turns, WaitedTooLong } from '#/lib/turns.ts';
import { ARTWORK_SIZES, uploadsBase } from '#/ui/public/media.ts';

// Serves the site's pictures from its own origin, which saves the browser a connection to where
// they are. They're all sent as they came: the CMS's crops, video posters and maps from its bucket,
// and Apple Music's artwork from Apple.

const MAX_CACHE_BYTES = 16 * 1024 * 1024;
const MAX_UPSTREAM_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';
// Each picture can take up to 10 MiB while it downloads.
const loading = turns(4);
// Twice what /posts asks for. Something that asks for more would keep readers waiting for seconds,
// so past this they get the originals.
const MAX_PENDING = 110;
// A full line takes two or three seconds. It would take minutes if the bucket stalled, since
// FETCH_TIMEOUT_MS only starts with a picture's turn, so a picture waits no longer than this for it.
export const MAX_WAIT_MS = 5_000;

export interface StoredPicture {
  bytes: Uint8Array;
  type: string;
}

const cache = new Map<string, StoredPicture>();
const pending = new Map<string, Promise<StoredPicture | null>>();
let cachedBytes = 0;

// The Apple Watch app asks for a crop's own name (apple/HighForThis/API/AppConfiguration.swift)
const WATCH_PATH = /^\/img\/jpeg\/440\/(.+)\.(?:webp|avif)$/i;
// The size is in the file's name
const ARTWORK_PATH =
  /^\/img\/am\/(is[1-5]-ssl)\/(image\/thumb\/(?:[A-Za-z0-9_.,%-]+\/)*([1-9]\d*)x\3(?!\d)[A-Za-z0-9_.,%-]*\.webp)$/;
const CROP_PATH = /^\/img\/u\/(.+\.(?:webp|avif))$/i;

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

/**
 * The path in the bucket of the JPEG beside the crop that a `/img/jpeg/440/...` pathname names. The
 * CMS makes it for the watch, which can't decode WebP or AVIF (graphql/src/uploads/webpCrops.ts).
 */
export function parseWatchPath(pathname: string): string | null {
  const [, crop] = WATCH_PATH.exec(pathname) ?? [];
  return crop && isSafeRelativePath(crop) ? `${crop}-440w.jpg` : null;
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

/** Thrown for a picture that's too large to serve through here, or when the line is too long. */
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

async function fetchStored(url: string, types: string[]): Promise<StoredPicture | null> {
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
  if (!types.includes(type) || !stored.body) {
    await stored.body?.cancel();
    throw new Error(`${url} answered ${stored.status} with ${type || 'no type'}`);
  }
  return { bytes: await readImageBytes(stored, url), type };
}

/**
 * Loads a picture as it's stored in the bucket or at Apple, if its type is one that's asked for. It's
 * loaded into memory, once for everyone who asks meanwhile, and kept there by its key: the upstream
 * timeout then finishes on datacenter links and never cuts off a slow client mid-stream.
 */
async function loadStored(
  url: string | null,
  types: string[],
  key = url
): Promise<StoredPicture | null> {
  if (!url || !key) return null;
  const hit = getCached(key);
  if (hit) return hit;

  let inflight = pending.get(key);
  if (!inflight) {
    if (pending.size >= MAX_PENDING) throw new UseOriginal(url);
    inflight = loading
      .take(() => fetchStored(url, types), MAX_WAIT_MS)
      .then((picture) => {
        if (picture) remember(key, picture);
        return picture;
      })
      .catch((error: unknown) => {
        throw error instanceof WaitedTooLong ? new UseOriginal(url) : error;
      })
      .finally(() => pending.delete(key));
    pending.set(key, inflight);
  }
  return inflight;
}

/** What loads the picture that a `/img/...` pathname names, or null when it names none of them */
export function pictureLoader(pathname: string) {
  const crop = parseCropPath(pathname);
  if (crop) return () => loadStored(bucketUrl(crop), ['image/webp', 'image/avif']);
  const artwork = parseArtworkPath(pathname);
  if (artwork) return () => loadStored(artwork, ['image/webp']);
  const jpeg = parseWatchPath(pathname);
  return jpeg ? () => loadStored(bucketUrl(jpeg), ['image/jpeg']) : null;
}

/** How long the shows' and places' maps are kept, here and then by browsers and the CDN */
export const MAP_MAX_AGE = 300;

/**
 * Loads a picture that a map starts with: the shows' map, or one of the places'. GraphQL saves the
 * next map's in its place (graphql/src/jobs/shows-map.ts), so it's loaded again every few minutes.
 */
export function loadMap(
  map: 'shows' | `places/${PlacesMap}`,
  frame: ShowsMapFrame,
  theme: MapTheme
) {
  const url = bucketUrl(`maps/${map}/${frame}/${theme}.avif`);
  const period = Math.floor(Date.now() / 1000 / MAP_MAX_AGE);
  return loadStored(url, ['image/avif'], `${url} ${period}`);
}

/** Answers a request with a picture, or with where it is when it can't be sent through here */
export async function sendPicture(
  path: string,
  load: () => Promise<StoredPicture | null>,
  cacheControl: string
) {
  try {
    const picture = await load();
    if (!picture) {
      return new Response('Not Found', {
        status: 404,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return new Response(Buffer.from(picture.bytes), {
      headers: {
        'Cache-Control': cacheControl,
        'Content-Length': String(picture.bytes.byteLength),
        'Content-Type': picture.type,
      },
    });
  } catch (error) {
    if (error instanceof UseOriginal) {
      return createRedirectResponse(error.url, { headers: { 'Cache-Control': 'no-store' } });
    }
    logger.warn({ err: error, path }, 'Could not serve image');
    return new Response('Image unavailable', {
      status: 502,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
}

/**
 * Starts loading an LCP image during SSR, so the browser's immediate image request joins it
 * or hits memory straight away.
 */
export function warmPicture(href?: string | null) {
  if (!href || process.env.NODE_ENV === 'test' || !loading.free) return;
  void pictureLoader(href)?.().catch(() => {});
}
