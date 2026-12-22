import { Supercluster } from '@maplibre/geojson-vt';
import type { SVGMapRendererOptions } from '@versatiles/svg-renderer';

import type { MapTheme } from '@highforthis/shared/venue-map';

import { styleFor } from '#/ui/public/map.tsx';
import {
  pinClusters,
  pinFeatures,
  pinLayers,
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
  type ShowsMapPin,
} from '#/ui/public/shows-map-pins.ts';

/** West, south, east and north */
export type MapBounds = readonly [west: number, south: number, east: number, north: number];
type Style = SVGMapRendererOptions['style'];

const SOURCE = 'venues';
/** The width of the world at zoom 0, in pixels, as MapLibre has it */
const WORLD = 512;
const MAX_ZOOM = 13;
/**
 * Room around the middles of the pins: at the sides for half of a venue's name, above for half of a
 * pin, and below for a name and the map's credits.
 */
const MARGIN = { side: 44, top: 40, bottom: 72 };
const FETCH_TIMEOUT_MS = 10_000;

/** How far down the world a latitude is, from 0 to 1 */
function mercatorY(latitude: number) {
  const sin = Math.sin((latitude * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
}

const latitudeAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Where to look from to have all of `bounds` in a frame, however narrow the page makes it */
export function viewOf([west, south, east, north]: MapBounds, frame: ShowsMapFrame): MapView {
  const { narrowest, height } = showsMapFrames[frame];
  const [top, bottom] = [mercatorY(north), mercatorY(south)];
  // Dividing by the nothing between a single venue's edges leaves it to the furthest zoom in
  const zoom = Math.min(
    MAX_ZOOM,
    Math.log2((narrowest - MARGIN.side * 2) / (((east - west) / 360) * WORLD)),
    Math.log2((height - MARGIN.top - MARGIN.bottom) / ((bottom - top) * WORLD))
  );
  const lower = (MARGIN.bottom - MARGIN.top) / 2 / (WORLD * 2 ** zoom);
  return { center: [(west + east) / 2, latitudeAt((top + bottom) / 2 + lower)], zoom };
}

/** The pins there are at a zoom, put together as MapLibre does it: by the same code */
export function clustersAt(pins: readonly ShowsMapPin[], zoom: number) {
  const clusters = new Supercluster({
    ...pinClusters,
    extent: WORLD,
    map: (venue) => ({ shows: venue?.shows }),
    reduce: (total, { shows }) => {
      total.shows = Number(total.shows) + Number(shows);
    },
  });
  clusters.load(pinFeatures(pins).features);
  return clusters.getClusters([-180, -90, 180, 90], Math.floor(zoom));
}

const fetchInTime = (url: string) => fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

/**
 * The map's style, with the pins on it. It's without the names along water and the shields on
 * roads, which the renderer puts in other places than MapLibre does: they'd move when it takes over.
 */
async function styleWith(pins: readonly ShowsMapPin[], view: MapView, theme: MapTheme) {
  const response = await fetchInTime(styleFor(theme === 'dark'));
  if (!response.ok) {
    throw new Error(`The ${theme} map's style returned ${response.status}`);
  }
  const style = (await response.json()) as Style;
  const moves = (layer: Style['layers'][number]) =>
    layer.type === 'symbol' &&
    (layer.id.includes('shield') ||
      (layer.id.startsWith('water') && layer.layout?.['symbol-placement'] === 'line'));
  return {
    ...style,
    sources: {
      ...style.sources,
      [SOURCE]: {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: clustersAt(pins, view.zoom) },
      },
    },
    layers: [
      ...style.layers.filter((layer) => !moves(layer)),
      ...(pinLayers(SOURCE, theme === 'dark') as Style['layers']),
    ],
  } satisfies Style;
}

/**
 * The map a page starts with, as MapLibre would draw it: an AVIF at twice the frame's size, for
 * screens with two pixels to a point. Its words are outlines from the map's own fonts, but for a few
 * letters those don't have. Rejects when any piece of it is missing.
 */
export async function drawShowsMap(
  pins: readonly ShowsMapPin[],
  view: MapView,
  frame: ShowsMapFrame,
  theme: MapTheme
) {
  // Loaded here so that idle processes and other tests don't have them in memory
  const [style, { renderToSVG }, { default: sharp }] = await Promise.all([
    styleWith(pins, view, theme),
    import('@versatiles/svg-renderer'),
    import('sharp'),
  ]);
  // No picture is made from the same pixels twice, and the operations libvips keeps for that hold
  // on to hundreds of megabytes. Loading sharp turns the cache on, so it's turned off after.
  sharp.cache(false);
  const { width, height } = showsMapFrames[frame];
  const [lon, lat] = view.center;
  const svg = await renderToSVG({
    style,
    lon,
    lat,
    zoom: view.zoom,
    width,
    height,
    labels: 'glyphs',
    strict: true,
    onWarning: () => {},
    fetch: fetchInTime,
  });
  // Each see-through path is a layer of its own to draw, and near to there are thousands of roads:
  // seconds of work. See-through strokes look the same, and are drawn at once.
  const strokes = svg.replace(
    /(<path [^>]*fill="none"(?![^>]* stroke-opacity)[^>]*) opacity=("[\d.]+" \/>)/g,
    '$1 stroke-opacity=$2'
  );
  // An SVG's own size is 72 dots to the inch. An AVIF of a map is a little over half the size of a
  // WebP as good, and 4:4:4 keeps the edges of the pins and their numbers sharp. The usual effort, 4,
  // takes over three times as long for a file a twentieth smaller that looks the same.
  return sharp(Buffer.from(strokes), { density: 144 })
    .avif({ quality: 50, chromaSubsampling: '4:4:4', effort: 3 })
    .toBuffer();
}
