import { gql } from 'graphql-tag';
import { Cookie } from 'remix/headers';

import type { MapTheme } from '@highforthis/shared/map-style';

import { makePicture } from '#/lib/pictures.ts';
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

const MAX_CACHED = 50;
// Drawing a map takes a tile or two, tens of megabytes and the server's attention, and anyone
// can ask for every venue's at once, as a crawler does. So they're drawn in turn.
const drawing = turns(2);
const renderedMaps = new Map<string, Promise<Uint8Array>>();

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

/** URL for a venue's map preview: the stored one, or without it, one this server draws. */
export function venueMapUrl(slug: string, theme: MapTheme, stored?: string | null) {
  return stored ? uploadUrl(stored, `${theme}.webp`) : routes.venueMap.href({ slug, theme });
}

/** Draws a preview that isn't stored: it's being prepared, it failed, or there is no bucket. */
export function renderVenueMapImage(latitude: number, longitude: number, theme: MapTheme) {
  const key = `${theme}:${latitude},${longitude}`;
  let preview = renderedMaps.get(key);
  if (!preview) {
    preview = drawing.take(() => makePicture('venueMap', latitude, longitude, theme));
    preview.catch(() => {
      if (renderedMaps.get(key) === preview) renderedMaps.delete(key);
    });
    const [oldest] = renderedMaps.keys();
    if (renderedMaps.size >= MAX_CACHED) renderedMaps.delete(oldest);
    renderedMaps.set(key, preview);
  }
  return preview;
}
