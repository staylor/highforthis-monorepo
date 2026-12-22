import type { SVGMapRenderer, SVGMapRendererOptions } from '@versatiles/svg-renderer';

export type MapTheme = 'light' | 'dark';

const STYLES = 'https://tiles.openfreemap.org/styles';
const PINK = '#c20070';
const SIZE = 300;
const ZOOM = 15;
const TILE_CACHE_BYTES = 32 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
// Change the version when the drawing changes, so that stored previews are drawn again.
export const VENUE_MAP_VERSION = '1';
/** The coordinates in a stored preview's path, to about a metre at the equator */
export const venueMapPlace = (latitude: number, longitude: number) =>
  `${latitude.toFixed(5)},${longitude.toFixed(5)}`;

const timedFetch = (url: string) =>
  globalThis.fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

async function rendererFor(theme: MapTheme) {
  const response = await timedFetch(`${STYLES}/${theme === 'dark' ? 'dark' : 'positron'}`);
  if (!response.ok) {
    throw new Error(`OpenFreeMap style ${theme} returned ${response.status}`);
  }
  const style = (await response.json()) as SVGMapRendererOptions['style'];
  delete style.sprite;
  // Skip highway shields (warn on null refs) and dense building/footpath layers to keep static
  // WebP previews small (~12 KB) and fast to rasterize.
  style.layers = style.layers.filter(
    ({ id }) => !id.includes('shield') && id !== 'building' && id !== 'highway_path'
  );
  const { SVGMapRenderer: Renderer } = await import('@versatiles/svg-renderer');
  return new Renderer({
    style,
    labels: 'glyphs',
    tileCacheSize: TILE_CACHE_BYTES,
    strict: true,
    onWarning: () => {},
    fetch: timedFetch,
  });
}

function withVenuePin(svg: string, theme: MapTheme): string {
  const half = SIZE / 2;
  const haloOpacity = theme === 'dark' ? '0.3' : '0.2';
  const stroke = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  const pin = `<circle cx="${half}" cy="${half}" r="18" fill="${PINK}" fill-opacity="${haloOpacity}"/><circle cx="${half}" cy="${half}" r="9" fill="${PINK}" stroke="${stroke}" stroke-width="2.5"/>`;
  return svg.replace('</svg>', `${pin}</svg>`);
}

/** Draws a batch of venues, which share their style and tiles. */
export function venueMapRenderer() {
  const renderers = new Map<MapTheme, Promise<SVGMapRenderer>>();

  /** A 600×600 WebP at twice the displayed size, with the venue's pin. */
  return async function drawVenueMap(latitude: number, longitude: number, theme: MapTheme) {
    const renderer = renderers.get(theme) ?? rendererFor(theme);
    renderers.set(theme, renderer);
    let svg: string;
    try {
      svg = await (
        await renderer
      ).renderSVG({ lon: longitude, lat: latitude, zoom: ZOOM, width: SIZE, height: SIZE });
    } catch (error) {
      // The next draw starts over: the style may come then, and the tiles' address changes weekly
      if (renderers.get(theme) === renderer) renderers.delete(theme);
      throw error;
    }
    const { default: sharp } = await import('sharp');
    return sharp(Buffer.from(withVenuePin(svg, theme)), { density: 144 })
      .webp({ quality: 82, effort: 2 })
      .toBuffer();
  };
}
