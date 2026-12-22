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

/** What a preview is drawn from */
export interface ShowsMapSnapshot {
  bounds: MapBounds;
  pins: ShowsMapPin[];
}

const renderedMaps = new Map<string, Promise<Uint8Array>>();

export function parseShowsMapFrame(frame: string): ShowsMapFrame | null {
  return SHOWS_MAP_FRAMES.find((name) => name === frame) ?? null;
}

/** Deterministic content hash for a shows-map preview's bounds and venue pins. */
function showsMapHash({ bounds, pins }: ShowsMapSnapshot): string {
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
export function showsMapPreviewUrls(snapshot: ShowsMapSnapshot) {
  const searchParams = { h: showsMapHash(snapshot), v: DRAWING };
  const urls = (theme: MapTheme) =>
    Object.fromEntries(
      SHOWS_MAP_FRAMES.map((frame) => [
        frame,
        routes.showsMap.href({ frame, theme }, { searchParams }),
      ])
    ) as Record<ShowsMapFrame, string>;
  return { light: urls('light'), dark: urls('dark') };
}

/** Whether a URL is of these shows as they're drawn now, and can be served as immutable. */
export function namesShowsMap(search: URLSearchParams, snapshot: ShowsMapSnapshot) {
  return search.get('v') === DRAWING && search.get('h') === showsMapHash(snapshot);
}

/** The preview a URL names, when it's drawn or being drawn */
export function keptShowsMap(frame: ShowsMapFrame, theme: MapTheme, search: URLSearchParams) {
  if (search.get('v') !== DRAWING) return undefined;
  return renderedMaps.get(`${frame}:${theme}:${search.get('h')}`);
}

/** Renders (or joins an in-flight render of) a shows-map preview. */
export function renderShowsMapImage(
  snapshot: ShowsMapSnapshot,
  theme: MapTheme,
  frame: ShowsMapFrame
): Promise<Uint8Array> {
  // A few letters aren't in the map's own fonts, such as ones with accents put on separately
  selectBundledFonts();
  const key = `${frame}:${theme}:${showsMapHash(snapshot)}`;
  let preview = renderedMaps.get(key);
  if (!preview) {
    const { bounds, pins } = snapshot;
    preview = drawing.take(() => drawShowsMap(pins, viewOf(bounds, frame), frame, theme));
    preview.catch(() => {
      if (renderedMaps.get(key) === preview) renderedMaps.delete(key);
    });
    const [oldest] = renderedMaps.keys();
    if (renderedMaps.size >= MAX_CACHED) renderedMaps.delete(oldest);
    renderedMaps.set(key, preview);
  }
  return preview;
}
