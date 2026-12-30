import type { CircleLayerSpecification, SymbolLayerSpecification } from 'maplibre-gl';

import { PINK } from './map-style.ts';

// The map of the shows, and those of the places, are drawn twice: by the servers, for the picture the page starts with
// (shows-map-drawing.ts), and by MapLibre in the browser, once a reader goes to use it
// (web/app/ui/public/shows-map.tsx). Both draw what's here, from the same place and at the same
// size, so that the one takes the other's place without anything on it moving. The browser loads
// this file, so it can't import what only a server has.

/** Where a map is looked at from */
export interface MapView {
  center: [longitude: number, latitude: number];
  zoom: number;
}

export interface ShowsMapPin {
  name: string;
  /** The link that identifies this pin in the interactive map. Pictures don't need it. */
  href?: string;
  latitude: number;
  longitude: number;
  /** The number on its pin, which pins that are put together add up. A place counts as one. */
  shows: number;
}

/**
 * The map's frame, in pixels, at each width of the page. The preview is drawn as wide as the frame
 * gets, and a narrower one shows the middle of it, so that it and its words are never scaled.
 * `narrowest` is the least of it there's room for, which its pins have to fit in. The widths are in
 * pixels, as the pictures are, so that larger text doesn't make a frame wider than its picture.
 */
export const showsMapFrames = {
  small: { media: '(width < 360px)', width: 312, height: 448, narrowest: 270 },
  phone: { media: '(360px <= width < 480px)', width: 432, height: 448, narrowest: 310 },
  tablet: { media: '(480px <= width < 768px)', width: 720, height: 500, narrowest: 430 },
  desktop: { media: '(width >= 768px)', width: 1232, height: 540, narrowest: 718 },
} as const;

export type ShowsMapFrame = keyof typeof showsMapFrames;
export const SHOWS_MAP_FRAMES = Object.keys(showsMapFrames) as ShowsMapFrame[];

/** The maps of the places: all of them, the restaurants and the bars */
export const PLACES_MAPS = ['all', 'eats', 'drinks'] as const;
export type PlacesMap = (typeof PLACES_MAPS)[number];

/** The site maps whose starting pictures GraphQL draws: the shows' and each of the places' */
export type SiteMapId = 'shows' | `places/${PlacesMap}`;

/** Pins that would be on top of each other are one, with all their shows. */
export const pinClusters = { radius: 40, maxZoom: 16 };

export const pinFeatures = (pins: readonly ShowsMapPin[], revision = 0) => ({
  type: 'FeatureCollection' as const,
  features: pins.map(({ name, href, latitude, longitude, shows }) => ({
    type: 'Feature' as const,
    properties: { name, shows, ...(href && { href, revision }) },
    geometry: { type: 'Point' as const, coordinates: [longitude, latitude] },
  })),
});

export const PINS = 'venue-pins';

/**
 * The venues' pins, each with its number of shows, and a venue's name under one that's only its
 * own. A map finds room for its words from its last layer to its first: the numbers are always
 * there, a name is where it doesn't cover another pin's, and the map's own words are where they
 * wouldn't show from behind a pin. The places' pins are `plain`: only one that's several places has
 * a number.
 */
export function pinLayers(
  source: string,
  dark: boolean,
  plain = false
): (CircleLayerSpecification | SymbolLayerSpecification)[] {
  const number = {
    'text-field': ['to-string', ['get', 'shows']],
    'text-font': ['Noto Sans Bold'],
    'text-size': 13,
    'text-allow-overlap': true,
  } satisfies SymbolLayerSpecification['layout'];
  return [
    {
      id: PINS,
      type: 'circle',
      source,
      paint: {
        'circle-color': PINK,
        'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'shows']], 1, 13, 10, 28],
        'circle-stroke-color': dark ? '#0a0a0a' : '#fff',
        'circle-stroke-width': 2,
      },
    },
    {
      // Not seen: it keeps the map's words from under the pins
      id: 'venue-room',
      type: 'symbol',
      source,
      layout: { ...number, 'text-padding': 14 },
      paint: { 'text-opacity': 0 },
    },
    {
      id: 'venue-names',
      type: 'symbol',
      source,
      filter: ['!', ['has', 'point_count']],
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Bold'],
        'text-size': 12,
        'text-anchor': 'top',
        'text-offset': [0, 1.5],
        // Half of a name fits beside the outermost pins (MARGIN in areas.ts)
        'text-max-width': 7,
      },
      paint: {
        'text-color': dark ? '#fff' : '#171717',
        'text-halo-color': dark ? '#0a0a0a' : '#fff',
        'text-halo-width': 1.5,
      },
    },
    {
      id: 'venue-counts',
      type: 'symbol',
      source,
      ...(plain && { filter: ['has', 'point_count'] }),
      layout: { ...number, 'text-padding': 4 },
      paint: { 'text-color': '#fff' },
    },
  ];
}
