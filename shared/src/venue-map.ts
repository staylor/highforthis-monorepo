import type {
  FetchFunction,
  SVGMapRenderer,
  SVGMapRendererOptions,
} from '@versatiles/svg-renderer';

export type MapTheme = 'light' | 'dark';

const STYLES = 'https://tiles.openfreemap.org/styles';
const PINK = '#c20070';
const SIZE = 300;
const ZOOM = 15;
const TILE_CACHE_BYTES = 32 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
// Change the version when the drawing changes. Stored previews and web fallbacks use
// the same version and the same precision, about a metre at the equator.
export const VENUE_MAP_VERSION = '1';
export const venueMapPlace = (latitude: number, longitude: number) =>
  `${latitude.toFixed(5)},${longitude.toFixed(5)}`;

const timedFetch: FetchFunction = (url, init) =>
  globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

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

function withVenuePin(svg: string, theme: MapTheme): string {
  const half = SIZE / 2;
  const haloOpacity = theme === 'dark' ? '0.3' : '0.2';
  const stroke = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  const pin = `<circle cx="${half}" cy="${half}" r="18" fill="${PINK}" fill-opacity="${haloOpacity}"/><circle cx="${half}" cy="${half}" r="9" fill="${PINK}" stroke="${stroke}" stroke-width="2.5"/>`;
  return svg.replace('</svg>', `${pin}</svg>`);
}

/** Reuse styles and tiles for one batch. The caches can go with it once the batch is done. */
export function venueMapRenderer() {
  const renderers = new Map<MapTheme, Promise<SVGMapRenderer>>();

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

  /** A 600×600 WebP at twice the displayed size, with the venue's pin. */
  return async function drawVenueMap(latitude: number, longitude: number, theme: MapTheme) {
    const renderer = await getRenderer(theme);
    const svg = await renderer.renderSVG({
      lon: longitude,
      lat: latitude,
      zoom: ZOOM,
      width: SIZE,
      height: SIZE,
    });
    const { default: sharp } = await import('sharp');
    return sharp(Buffer.from(withVenuePin(svg, theme)), { density: 144 })
      .webp({ quality: 82, effort: 2 })
      .toBuffer();
  };
}
