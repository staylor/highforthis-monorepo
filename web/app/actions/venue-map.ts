import type {
  FetchFunction,
  SVGMapRenderer,
  SVGMapRendererOptions,
} from '@versatiles/svg-renderer';
import { gql } from 'graphql-tag';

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
const MAX_CACHED = 200;
const TILE_CACHE_BYTES = 32 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

const renderers = new Map<MapTheme, Promise<SVGMapRenderer>>();
const renderedMaps = new Map<string, Promise<Uint8Array>>();

const timedFetch: FetchFunction = (url, init) =>
  globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

export function parseVenueMapTheme(theme: string): MapTheme | null {
  return theme === 'light' || theme === 'dark' ? theme : null;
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
      const style = (await response.json()) as SVGMapRendererOptions['style'];
      const { SVGMapRenderer: Renderer } = await import('@versatiles/svg-renderer');
      return new Renderer({
        style,
        labels: 'glyphs',
        tileCacheSize: TILE_CACHE_BYTES,
        strict: true,
        onWarning: () => {},
        fetch: timedFetch,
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
  const key = `${theme}:${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  let pending = renderedMaps.get(key);
  if (pending) {
    // Refresh recency in LRU order
    renderedMaps.delete(key);
    renderedMaps.set(key, pending);
    return pending;
  }

  pending = (async () => {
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
      .webp({ quality: 85 })
      .toBuffer();
    return new Uint8Array(webp);
  })();

  pending.catch(() => renderedMaps.delete(key));
  if (renderedMaps.size >= MAX_CACHED) {
    const oldest = renderedMaps.keys().next().value;
    if (oldest !== undefined) renderedMaps.delete(oldest);
  }
  renderedMaps.set(key, pending);
  return pending;
}
