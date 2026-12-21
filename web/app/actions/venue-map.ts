import type {
  FetchFunction,
  SVGMapRenderer,
  SVGMapRendererOptions,
} from '@versatiles/svg-renderer';
import { gql } from 'graphql-tag';
import { Cookie } from 'remix/headers';

import { turns } from '#/lib/turns.ts';
import { routes } from '#/routes.ts';

export type MapTheme = 'light' | 'dark';

export const venueMapQuery = gql`
  query VenueMap($slug: String!) {
    venue(slug: $slug) {
      coordinates {
        latitude
        longitude
      }
    }
  }
`;

const STYLES = 'https://tiles.openfreemap.org/styles';
const PINK = '#c20070';
const SIZE = 300;
const ZOOM = 15;
// Both themes of a couple of hundred venues, at 10 to 25 KB each
const MAX_CACHED = 400;
const TILE_CACHE_BYTES = 32 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
// In every preview's URL, which the browser and the CDN keep for a year. Previews drawn another
// way need another number here to be seen.
const DRAWING = '1';
// Drawing a map takes a tile or two, tens of megabytes and the server's attention, and anyone
// can ask for every venue's at once, as a crawler does. So they're drawn in turn.
const drawing = turns(2);

const renderers = new Map<MapTheme, Promise<SVGMapRenderer>>();
const renderedMaps = new Map<string, Promise<Uint8Array>>();

const timedFetch: FetchFunction = (url, init) =>
  globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

export function parseVenueMapTheme(theme: string): MapTheme | null {
  return theme === 'light' || theme === 'dark' ? theme : null;
}

/**
 * The theme the reader's last page was in, which their next one starts its map in. The dark mode
 * switch keeps its choice where only the browser sees it, and tells the server with this cookie
 * (ui/public/dark-mode.tsx).
 */
export function readerMapTheme(request: Request): MapTheme {
  return Cookie.from(request.headers.get('cookie')).has('darkMode') ? 'dark' : 'light';
}

/** The coordinates as a preview's URL and the kept previews have them. */
const placeOf = (latitude: number, longitude: number) =>
  `${latitude.toFixed(5)},${longitude.toFixed(5)}`;

/**
 * URL for a venue's server-rendered WebP map preview. It names where the map is and how previews
 * are drawn, so what it answers with can be kept: a venue that moves, or previews drawn another
 * way, have another URL.
 */
export function venueMapUrl(
  slug: string,
  theme: MapTheme,
  point: { latitude: number; longitude: number }
) {
  return routes.venueMap.href(
    { slug, theme },
    { searchParams: { at: placeOf(point.latitude, point.longitude), v: DRAWING } }
  );
}

/** The coordinates a preview's URL names, when it's for previews as they're drawn now. */
const named = (search: URLSearchParams) => (search.get('v') === DRAWING ? search.get('at') : null);

/**
 * Whether a preview's URL is the one the venue's page has now. That one is kept for a year by the
 * browser and by the CDN, whose copy outlasts this server: every deploy starts with nothing drawn.
 */
export function namesVenueMap(
  search: URLSearchParams,
  point: { latitude: number; longitude: number }
) {
  return named(search) === placeOf(point.latitude, point.longitude);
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
 * The preview drawn, or being drawn, for the coordinates a preview's URL names. Only a venue's own
 * coordinates are ever drawn, so one that's kept needs no look at the venue.
 */
export function keptVenueMap(theme: MapTheme, search: URLSearchParams) {
  const at = named(search);
  return at ? kept(`${theme}:${at}`) : undefined;
}

async function resolveStyleForZoom(
  style: SVGMapRendererOptions['style']
): Promise<SVGMapRendererOptions['style']> {
  const sources = { ...style.sources };
  for (const [id, source] of Object.entries(sources)) {
    if (source.type === 'vector' && source.url) {
      const response = await timedFetch(source.url);
      if (response.ok) {
        const tileJson = (await response.json()) as {
          tiles?: string[];
          minzoom?: number;
          maxzoom?: number;
        };
        if (tileJson.tiles?.length) {
          const inlined = { ...source, tiles: tileJson.tiles };
          delete inlined.url;
          if (tileJson.minzoom !== undefined) inlined.minzoom = tileJson.minzoom;
          if (tileJson.maxzoom !== undefined) inlined.maxzoom = tileJson.maxzoom;
          sources[id] = inlined;
        }
      }
    }
  }
  const layers = style.layers.filter((layer) => {
    if (layer.maxzoom !== undefined && layer.maxzoom <= ZOOM) return false;
    if (layer.minzoom !== undefined && layer.minzoom > ZOOM) return false;
    // Skip highway shields (warn on null refs) and dense building/footpath layers to keep static
    // WebP previews small (~12 KB) and fast to rasterize.
    return !layer.id.includes('shield') && layer.id !== 'building' && layer.id !== 'highway_path';
  });
  const trimmed = { ...style, sources, layers };
  delete trimmed.sprite;
  return trimmed;
}

// The renderer discovers label ranges only after decoding the tiles. Start the common
// Latin street labels with the style so the first preview avoids a second round trip.
function previewFetch(template?: string): FetchFunction {
  if (!template) return timedFetch;
  const latin = template.replace('{fontstack}', 'Noto Sans Regular').replace('{range}', '0-255');
  const bytes = timedFetch(latin)
    .then((response) => (response.ok ? response.arrayBuffer() : null))
    .catch(() => null);
  return async (url, init) => {
    if (url === latin) {
      const glyphs = await bytes;
      if (glyphs) return new Response(glyphs);
    }
    return timedFetch(url, init);
  };
}

function getRenderer(theme: MapTheme): Promise<SVGMapRenderer> {
  let pending = renderers.get(theme);
  if (!pending) {
    pending = (async () => {
      const styleUrl = `${STYLES}/${theme === 'dark' ? 'dark' : 'positron'}`;
      const response = await timedFetch(styleUrl);
      if (!response.ok) {
        throw new Error(`OpenFreeMap style ${theme} returned ${response.status}`);
      }
      const style = await resolveStyleForZoom(
        (await response.json()) as SVGMapRendererOptions['style']
      );
      const { SVGMapRenderer: Renderer } = await import('@versatiles/svg-renderer');
      return new Renderer({
        style,
        labels: 'glyphs',
        tileCacheSize: TILE_CACHE_BYTES,
        strict: true,
        onWarning: () => {},
        fetch: previewFetch(style.glyphs),
      });
    })();
    pending.catch(() => renderers.delete(theme));
    renderers.set(theme, pending);
  }
  return pending;
}

function withVenuePin(svg: string, theme: MapTheme): string {
  const half = SIZE / 2;
  const haloOpacity = theme === 'dark' ? '0.3' : '0.2';
  const stroke = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  const pin = `<circle cx="${half}" cy="${half}" r="18" fill="${PINK}" fill-opacity="${haloOpacity}"/><circle cx="${half}" cy="${half}" r="9" fill="${PINK}" stroke="${stroke}" stroke-width="2.5"/>`;
  return svg.replace('</svg>', `${pin}</svg>`);
}

/**
 * Renders a 600×600 (@2x) WebP preview of a venue's OpenFreeMap location with the site's pink pin,
 * reused in a bounded in-memory LRU cache so the venue page paints a real map with zero JS.
 */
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

  pending = drawing.take(async () => {
    const renderer = await getRenderer(theme);
    const svg = await renderer.renderSVG({
      lon: longitude,
      lat: latitude,
      zoom: ZOOM,
      width: SIZE,
      height: SIZE,
    });
    const { default: sharp } = await import('sharp');
    const webp = await sharp(Buffer.from(withVenuePin(svg, theme)), { density: 144 })
      .webp({ quality: 82, effort: 2 })
      .toBuffer();
    return new Uint8Array(webp);
  });

  pending.catch(() => renderedMaps.delete(key));
  if (renderedMaps.size >= MAX_CACHED) {
    const oldest = renderedMaps.keys().next().value;
    if (oldest !== undefined) renderedMaps.delete(oldest);
  }
  renderedMaps.set(key, pending);
  return pending;
}

/** Pre-loads sharp and the default OpenFreeMap style on server start so the first venue is fast. */
export function warmVenueMapRenderer() {
  if (process.env.NODE_ENV === 'test') return;
  void Promise.allSettled([import('sharp'), getRenderer('light')]);
}

/**
 * Starts rendering a venue's preview during page SSR so the browser's image request joins it. It's
 * a head start and no more, so it's only taken when a map can be drawn now: what waits its turn
 * is then a map that a browser has asked for, not one for every page a crawler has read.
 */
export function warmVenueMap(latitude: number, longitude: number, theme: MapTheme) {
  if (process.env.NODE_ENV === 'test' || !drawing.free) return;
  void renderVenueMapImage(latitude, longitude, theme).catch(() => {});
}
