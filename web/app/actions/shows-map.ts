import { createHash } from 'node:crypto';

import {
  SHOWS_MAP_VERSION as DRAWING,
  showsMapRenderer,
  type ShowsMapBounds,
  type ShowsMapPin,
  type ShowsMapPreviewSize,
} from '@highforthis/shared/shows-map';
import type { MapTheme } from '@highforthis/shared/venue-map';

import { turns } from '#/lib/turns.ts';
import { routes } from '#/routes.ts';

import { selectBundledFonts } from './fonts.ts';

// Light and dark × mobile and desktop for a few recent snapshots of the upcoming shows
const MAX_CACHED = 24;
const RENDERER_MAX_AGE_MS = 60 * 60_000;
const RENDERER_IDLE_MS = 5 * 60_000;
const drawing = turns(2);
const drawShowsMap = showsMapRenderer({ maxAgeMs: RENDERER_MAX_AGE_MS, idleMs: RENDERER_IDLE_MS });

interface ShowsMapSnapshot {
  bounds: ShowsMapBounds;
  pins: ShowsMapPin[];
}

const snapshots = new Map<string, ShowsMapSnapshot>();
const renderedMaps = new Map<string, Promise<Uint8Array>>();

export function parseShowsMapSize(size: string): ShowsMapPreviewSize | null {
  return size === 'mobile' || size === 'desktop' ? size : null;
}

/** Deterministic content hash for a shows-map preview's bounds and venue pins. */
function showsMapHash(bounds: ShowsMapBounds, pins: readonly ShowsMapPin[]): string {
  const payload = {
    b: bounds.map((n) => Number(n.toFixed(4))),
    p: pins.map((pin) => [
      Number(pin.latitude.toFixed(4)),
      Number(pin.longitude.toFixed(4)),
      pin.shows,
      pin.name,
    ]),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('base64url').slice(0, 12);
}

/** URLs for the light/dark × mobile/desktop server-rendered WebP shows-map previews. */
export function showsMapPreviewUrls(bounds: ShowsMapBounds, pins: readonly ShowsMapPin[]) {
  const h = showsMapHash(bounds, pins);
  const url = (size: ShowsMapPreviewSize, theme: MapTheme) =>
    routes.showsMap.href({ size, theme }, { searchParams: { h, v: DRAWING } });
  return {
    hash: h,
    light: { mobile: url('mobile', 'light'), desktop: url('desktop', 'light') },
    dark: { mobile: url('mobile', 'dark'), desktop: url('desktop', 'dark') },
  };
}

/** Records a rendered snapshot by its hash so the image request can skip a redundant GraphQL query. */
export function rememberShowsMap(bounds: ShowsMapBounds, pins: ShowsMapPin[]): string {
  const hash = showsMapHash(bounds, pins);
  snapshots.delete(hash);
  if (snapshots.size >= MAX_CACHED) {
    const oldest = snapshots.keys().next().value;
    if (oldest !== undefined) snapshots.delete(oldest);
  }
  snapshots.set(hash, { bounds, pins });
  return hash;
}

function kept(key: string) {
  const pending = renderedMaps.get(key);
  if (pending) {
    renderedMaps.delete(key);
    renderedMaps.set(key, pending);
  }
  return pending;
}

/** Only URLs for this rendering version may be served as immutable. */
export function requestedShowsMapHash(search: URLSearchParams) {
  return search.get('v') === DRAWING ? search.get('h') : null;
}

/** Returns the snapshot and/or already-rendered preview matching `search` when warm. */
export function keptShowsMap(
  size: ShowsMapPreviewSize,
  theme: MapTheme,
  search: URLSearchParams
): { preview?: Promise<Uint8Array>; snapshot?: ShowsMapSnapshot; lasting: boolean } {
  const hash = requestedShowsMapHash(search);
  if (!hash) return { lasting: false };
  const snapshot = snapshots.get(hash);
  const preview = kept(`${size}:${theme}:${hash}`);
  if (snapshot) {
    snapshots.delete(hash);
    snapshots.set(hash, snapshot);
  }
  return { preview, snapshot, lasting: Boolean(preview || snapshot) };
}

/** Renders (or joins an in-flight render of) a shows-map WebP preview. */
export function renderShowsMapImage(
  bounds: ShowsMapBounds,
  pins: readonly ShowsMapPin[],
  theme: MapTheme,
  size: ShowsMapPreviewSize
): Promise<Uint8Array> {
  // Its pins have words on them: the shows' counts and the venues' names
  selectBundledFonts();
  const hash = showsMapHash(bounds, pins);
  const key = `${size}:${theme}:${hash}`;
  let pending = kept(key);
  if (pending) return pending;

  pending = drawing.take(() => drawShowsMap({ bounds, pins, theme, size }));
  const current = pending;
  pending.catch(() => {
    if (renderedMaps.get(key) === current) renderedMaps.delete(key);
  });
  if (renderedMaps.size >= MAX_CACHED) {
    const oldest = renderedMaps.keys().next().value;
    if (oldest !== undefined) renderedMaps.delete(oldest);
  }
  renderedMaps.set(key, pending);
  return pending;
}

/** Starts rendering the shows-map preview during SSR when a worker slot is free. */
export function warmShowsMap(bounds: ShowsMapBounds, pins: ShowsMapPin[], theme: MapTheme) {
  rememberShowsMap(bounds, pins);
  if (process.env.NODE_ENV === 'test' || !drawing.free) return;
  void renderShowsMapImage(bounds, pins, theme, 'mobile').catch(() => {});
}
