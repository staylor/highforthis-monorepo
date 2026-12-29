import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { Supercluster } from '@maplibre/geojson-vt';
import type { SVGMapRendererOptions } from '@versatiles/svg-renderer';

import { viewOf, WORLD, type ShowsMapSnapshot } from './areas.ts';
import { styleFor, type MapTheme } from './map-style.ts';
import {
  pinClusters,
  pinFeatures,
  pinLayers,
  SHOWS_MAP_FRAMES,
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
  type ShowsMapPin,
} from './shows-map.ts';

type Style = SVGMapRendererOptions['style'];

const SOURCE = 'venues';
const FETCH_TIMEOUT_MS = 10_000;

/** Raise it when the drawing changes, so that the saved pictures are drawn again. */
export const SHOWS_MAP_VERSION = 1;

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
async function styleWith(
  pins: readonly ShowsMapPin[],
  view: MapView,
  theme: MapTheme,
  plain?: boolean
) {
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
      ...(pinLayers(SOURCE, theme === 'dark', plain) as Style['layers']),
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
  theme: MapTheme,
  plain?: boolean
) {
  // Loaded here so that idle processes and other tests don't have them in memory
  const [style, { renderToSVG }, { default: sharp }] = await Promise.all([
    styleWith(pins, view, theme, plain),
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

export interface ShowsMapPicture {
  frame: ShowsMapFrame;
  theme: MapTheme;
  avif: Uint8Array;
}

/**
 * Draws the map for each of its frames, in light and dark. It's in a process of its own, as sharp and
 * the renderer keep the hundreds of megabytes they take for as long as theirs runs.
 */
export function drawShowsMaps(snapshot: ShowsMapSnapshot, signal?: AbortSignal) {
  const { promise, resolve, reject } = Promise.withResolvers<ShowsMapPicture[]>();
  const child = fork(fileURLToPath(import.meta.url), {
    execArgv: [],
    serialization: 'advanced',
    signal,
  });
  child
    .on('message', (pictures) => resolve(pictures as ShowsMapPicture[]))
    .on('error', reject)
    // It says what went wrong itself, in the same log
    .on('disconnect', () => reject(new Error("The shows map couldn't be drawn")));
  child.send(snapshot);
  return promise;
}

// What `drawShowsMaps` starts
if (import.meta.main) {
  process.once('message', async ({ bounds, pins, plain }: ShowsMapSnapshot) => {
    const pictures: ShowsMapPicture[] = [];
    for (const frame of SHOWS_MAP_FRAMES) {
      for (const theme of ['light', 'dark'] as const) {
        const avif = await drawShowsMap(pins, viewOf(bounds, frame), frame, theme, plain);
        pictures.push({ frame, theme, avif });
      }
    }
    process.send?.(pictures, () => process.disconnect?.());
  });
}
