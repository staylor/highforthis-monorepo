import { gql } from 'graphql-tag';
import { Cookie } from 'remix/headers';

import {
  venueMapRenderer,
  venueMapPlace as placeOf,
  VENUE_MAP_VERSION as DRAWING,
  type MapTheme,
} from '@highforthis/shared/venue-map';

import { turns } from '#/lib/turns.ts';
import { routes } from '#/routes.ts';
import { uploadUrl } from '#/ui/public/media.ts';

export const venueMapQuery = gql`
  query VenueMap($slug: String!) {
    venue(slug: $slug) {
      mapPreviewPath
      coordinates {
        latitude
        longitude
      }
    }
  }
`;

// Both themes of a couple of hundred venues, at 10 to 25 KB each
const MAX_CACHED = 400;
const RENDERER_MAX_AGE_MS = 60 * 60_000;
const RENDERER_IDLE_MS = 5 * 60_000;
// Drawing a map takes a tile or two, tens of megabytes and the server's attention, and anyone
// can ask for every venue's at once, as a crawler does. So they're drawn in turn.
const drawing = turns(2);
const drawVenueMap = venueMapRenderer({ maxAgeMs: RENDERER_MAX_AGE_MS, idleMs: RENDERER_IDLE_MS });

const renderedMaps = new Map<string, Promise<Uint8Array>>();
// Last known coordinates per slug while using local fallback previews, so cached-image hits
// stay bound to the venue that owns those coordinates.
const venuePlaces = new Map<string, string>();

export function parseVenueMapTheme(theme: string): MapTheme | null {
  return theme === 'light' || theme === 'dark' ? theme : null;
}

/**
 * The theme the reader's last page was in, which their next one starts its map in. The dark mode
 * switch keeps its choice where only the browser sees it, and tells the server with this cookie
 * (ui/public/dark-mode.tsx).
 */
export function readerMapTheme(request: Request): MapTheme {
  return Cookie.from(request.headers.get('cookie')).get('darkMode') === '1' ? 'dark' : 'light';
}

/**
 * URL for a venue's server-rendered WebP map preview. It names where the map is and how previews
 * are drawn, so what it answers with can be kept: a venue that moves, or previews drawn another
 * way, have another URL.
 */
export function venueMapUrl(
  slug: string,
  theme: MapTheme,
  point: { latitude: number; longitude: number },
  stored?: string | null
) {
  if (stored) return uploadUrl(stored, `${theme}.webp`);
  return routes.venueMap.href(
    { slug, theme },
    { searchParams: { at: placeOf(point.latitude, point.longitude), v: DRAWING } }
  );
}

/** The coordinates a preview's URL names, when it's for previews as they're drawn now. */
const named = (search: URLSearchParams) => (search.get('v') === DRAWING ? search.get('at') : null);

/**
 * The browser and CDN can keep a fallback for a year if its URL names the current drawing
 * and coordinates.
 */
export function namesVenueMap(
  search: URLSearchParams,
  point: { latitude: number; longitude: number }
) {
  return named(search) === placeOf(point.latitude, point.longitude);
}

/** Records a venue slug's current fallback coordinates so its preview request can skip GraphQL. */
export function rememberVenuePlace(slug: string, point: { latitude: number; longitude: number }) {
  const place = placeOf(point.latitude, point.longitude);
  venuePlaces.delete(slug);
  if (venuePlaces.size >= MAX_CACHED) {
    const oldest = venuePlaces.keys().next().value;
    if (oldest !== undefined) venuePlaces.delete(oldest);
  }
  venuePlaces.set(slug, place);
}

/** Clears a venue slug's remembered fallback coordinates once it has stored previews or moves away. */
export function forgetVenuePlace(slug: string) {
  venuePlaces.delete(slug);
}

/** A kept preview, which becomes the one used last. */
function kept(key: string) {
  const pending = renderedMaps.get(key);
  if (pending) {
    renderedMaps.delete(key);
    renderedMaps.set(key, pending);
  }
  return pending;
}

/**
 * The preview drawn, or being drawn, for a venue whose slug is already known to sit at the
 * coordinates its URL names, skipping a redundant GraphQL lookup.
 */
export function keptVenueMap(slug: string, theme: MapTheme, search: URLSearchParams) {
  const at = named(search);
  if (!at || venuePlaces.get(slug) !== at) return undefined;
  venuePlaces.delete(slug);
  venuePlaces.set(slug, at);
  return kept(`${theme}:${at}`);
}

/** The local fallback while a pair is being prepared or when there is no bucket. */
export async function renderVenueMapImage(
  latitude: number,
  longitude: number,
  theme: MapTheme
): Promise<Uint8Array> {
  const key = `${theme}:${placeOf(latitude, longitude)}`;
  let pending = kept(key);
  if (pending) {
    return pending;
  }

  pending = drawing.take(() => drawVenueMap(latitude, longitude, theme));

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

/**
 * Starts rendering a venue's preview during page SSR so the browser's image request joins it. It's
 * a head start and no more, so it's only taken when a map can be drawn now: what waits its turn
 * is then a map that a browser has asked for, not one for every page a crawler has read.
 */
export function warmVenueMap(slug: string, latitude: number, longitude: number, theme: MapTheme) {
  rememberVenuePlace(slug, { latitude, longitude });
  if (process.env.NODE_ENV === 'test' || !drawing.free) return;
  void renderVenueMapImage(latitude, longitude, theme).catch(() => {});
}
