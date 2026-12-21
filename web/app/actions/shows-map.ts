import { createHash } from 'node:crypto';

import type { MapTheme } from '@highforthis/shared/venue-map';

import { drawShowsMap, viewOf, type MapBounds } from '#/lib/shows-map-drawing.ts';
import { turns } from '#/lib/turns.ts';
import { routes } from '#/routes.ts';
import {
  SHOWS_MAP_FRAMES,
  type ShowsMapFrame,
  type ShowsMapPin,
} from '#/ui/public/shows-map-pins.ts';

import { selectBundledFonts } from './fonts.ts';

/** Part of a preview's URL, which it's kept under for good: another way of drawing has another. */
const DRAWING = '2';
// Light and dark × each of the frames, for the last few sets of shows
const MAX_CACHED = 24;
const drawing = turns(2);

interface ShowsMapSnapshot {
  bounds: MapBounds;
  pins: ShowsMapPin[];
}

const snapshots = new Map<string, ShowsMapSnapshot>();
const renderedMaps = new Map<string, Promise<Uint8Array>>();

export function parseShowsMapFrame(frame: string): ShowsMapFrame | null {
  return SHOWS_MAP_FRAMES.find((name) => name === frame) ?? null;
}

/** Deterministic content hash for a shows-map preview's bounds and venue pins. */
function showsMapHash(bounds: MapBounds, pins: readonly ShowsMapPin[]): string {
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

/** The URLs of the previews in light and dark, for each of the map's frames. */
export function showsMapPreviewUrls(bounds: MapBounds, pins: readonly ShowsMapPin[]) {
  const searchParams = { h: showsMapHash(bounds, pins), v: DRAWING };
  const urls = (theme: MapTheme) =>
    Object.fromEntries(
      SHOWS_MAP_FRAMES.map((frame) => [
        frame,
        routes.showsMap.href({ frame, theme }, { searchParams }),
      ])
    ) as Record<ShowsMapFrame, string>;
  return { light: urls('light'), dark: urls('dark') };
}

/** Records a rendered snapshot by its hash so the image request can skip a redundant GraphQL query. */
export function rememberShowsMap(bounds: MapBounds, pins: ShowsMapPin[]): string {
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
  frame: ShowsMapFrame,
  theme: MapTheme,
  search: URLSearchParams
): { preview?: Promise<Uint8Array>; snapshot?: ShowsMapSnapshot; lasting: boolean } {
  const hash = requestedShowsMapHash(search);
  if (!hash) return { lasting: false };
  const snapshot = snapshots.get(hash);
  const preview = kept(`${frame}:${theme}:${hash}`);
  if (snapshot) {
    snapshots.delete(hash);
    snapshots.set(hash, snapshot);
  }
  return { preview, snapshot, lasting: Boolean(preview || snapshot) };
}

/** Renders (or joins an in-flight render of) a shows-map preview. */
export function renderShowsMapImage(
  bounds: MapBounds,
  pins: readonly ShowsMapPin[],
  theme: MapTheme,
  frame: ShowsMapFrame
): Promise<Uint8Array> {
  // A few letters aren't in the map's own fonts, such as ones with accents put on separately
  selectBundledFonts();
  const hash = showsMapHash(bounds, pins);
  const key = `${frame}:${theme}:${hash}`;
  let pending = kept(key);
  if (pending) return pending;

  pending = drawing.take(() => drawShowsMap(pins, viewOf(bounds, frame), frame, theme));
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

/** Starts on the preview the reader's browser is about to ask for, when there's a turn free. */
export function warmShowsMap(
  bounds: MapBounds,
  pins: ShowsMapPin[],
  theme: MapTheme,
  request: Request
) {
  rememberShowsMap(bounds, pins);
  if (process.env.NODE_ENV === 'test' || !drawing.free) return;
  const frame = /Mobi/.test(request.headers.get('user-agent') ?? '') ? 'phone' : 'desktop';
  void renderShowsMapImage(bounds, pins, theme, frame).catch(() => {});
}
