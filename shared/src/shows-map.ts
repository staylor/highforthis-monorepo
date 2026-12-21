import type {
  FetchFunction,
  SVGMapRenderer,
  SVGMapRendererOptions,
  ViewOptions,
} from '@versatiles/svg-renderer';

import type { MapTheme } from './venue-map.ts';

const STYLES = 'https://tiles.openfreemap.org/styles';
const PINK = '#c20070';
const PADDING = 56;
const MAX_ZOOM = 13;
const CLUSTER_RADIUS = 40;
const TILE_CACHE_BYTES = 32 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

/** Bump when the shows map preview rendering changes so cached URLs rotate. */
export const SHOWS_MAP_VERSION = '1';

export type ShowsMapBounds = readonly [west: number, south: number, east: number, north: number];
export type ShowsMapPreviewSize = 'mobile' | 'desktop';

const SHOWS_MAP_SIZES: Record<ShowsMapPreviewSize, { width: number; height: number }> = {
  mobile: { width: 380, height: 500 },
  desktop: { width: 960, height: 540 },
};

export interface ShowsMapPin {
  latitude: number;
  longitude: number;
  shows: number;
  name: string;
}

const timedFetch: FetchFunction = (url, init) =>
  globalThis.fetch(url, { ...init, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });

function mercatorY(lat: number): number {
  const clamped = Math.max(-85.051129, Math.min(85.051129, lat));
  const sin = Math.sin((clamped * Math.PI) / 180);
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
}

function invMercatorY(y: number): number {
  const n = Math.PI - 2 * Math.PI * y;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

/** Computes a Web Mercator view matching MapLibre's `fitBounds(bounds, { padding: 56, maxZoom: 13 })`. */
export function fitShowsMapView(
  bounds: ShowsMapBounds,
  width: number,
  height: number
): Required<Pick<ViewOptions, 'lon' | 'lat' | 'zoom' | 'width' | 'height'>> {
  const [west, south, east, north] = bounds;
  const xMin = (west + 180) / 360;
  const xMax = (east + 180) / 360;
  const yMin = mercatorY(north);
  const yMax = mercatorY(south);
  const lon = (west + east) / 2;
  const lat = invMercatorY((yMin + yMax) / 2);
  const usableW = Math.max(1, width - PADDING * 2);
  const usableH = Math.max(1, height - PADDING * 2);
  const dx = Math.max(0, xMax - xMin);
  const dy = Math.max(0, yMax - yMin);
  // MapLibre uses a 512px world tile size at zoom 0
  const zoomX = dx > 0 ? Math.log2(usableW / (dx * 512)) : MAX_ZOOM;
  const zoomY = dy > 0 ? Math.log2(usableH / (dy * 512)) : MAX_ZOOM;
  const zoom = Math.max(1, Math.min(MAX_ZOOM, zoomX, zoomY));
  return { lon, lat, zoom, width, height };
}

async function resolveStyle(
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
  const layers = style.layers.filter(
    (layer) =>
      !layer.id.includes('shield') && layer.id !== 'building' && layer.id !== 'highway_path'
  );
  const trimmed = { ...style, sources, layers };
  delete trimmed.sprite;
  return trimmed;
}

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

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function pinRadius(shows: number): number {
  const t = Math.max(0, Math.min(1, (Math.sqrt(Math.max(1, shows)) - 1) / (Math.sqrt(10) - 1)));
  return 13 + t * 15;
}

interface ProjectedCluster {
  x: number;
  y: number;
  shows: number;
  count: number;
  name: string;
}

function clusterPins(
  pins: readonly ShowsMapPin[],
  project: (lonLat: [number, number]) => [number, number] | undefined,
  width: number,
  height: number
): ProjectedCluster[] {
  const margin = 48;
  const projected = pins
    .flatMap((pin) => {
      const xy = project([pin.longitude, pin.latitude]);
      if (!xy) return [];
      const [x, y] = xy;
      if (x < -margin || x > width + margin || y < -margin || y > height + margin) return [];
      return [{ x, y, shows: pin.shows, name: pin.name }];
    })
    .toSorted((a, b) => b.shows - a.shows);

  const clusters: ProjectedCluster[] = [];
  for (const pin of projected) {
    const existing = clusters.find(
      (cluster) => Math.hypot(cluster.x - pin.x, cluster.y - pin.y) <= CLUSTER_RADIUS
    );
    if (existing) {
      const total = existing.shows + pin.shows;
      existing.x = (existing.x * existing.shows + pin.x * pin.shows) / total;
      existing.y = (existing.y * existing.shows + pin.y * pin.shows) / total;
      existing.shows = total;
      existing.count += 1;
    } else {
      clusters.push({ x: pin.x, y: pin.y, shows: pin.shows, count: 1, name: pin.name });
    }
  }
  return clusters;
}

function withShowPins(svg: string, clusters: readonly ProjectedCluster[], theme: MapTheme): string {
  const stroke = theme === 'dark' ? '#0a0a0a' : '#ffffff';
  const labelFill = theme === 'dark' ? '#ffffff' : '#171717';
  const font = 'Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const parts: string[] = [];

  for (const cluster of clusters) {
    const r = pinRadius(cluster.shows);
    const cx = cluster.x.toFixed(1);
    const cy = cluster.y.toFixed(1);
    parts.push(
      `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="${PINK}" stroke="${stroke}" stroke-width="2"/>` +
        `<text x="${cx}" y="${(cluster.y + 4.5).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="${font}" font-size="13" font-weight="700">${cluster.shows}</text>`
    );
    if (cluster.count === 1) {
      const label = escapeXml(
        cluster.name.length > 22 ? `${cluster.name.slice(0, 21)}…` : cluster.name
      );
      const ly = (cluster.y + r + 14).toFixed(1);
      parts.push(
        `<text x="${cx}" y="${ly}" text-anchor="middle" fill="${labelFill}" stroke="${stroke}" stroke-width="3" paint-order="stroke" stroke-linejoin="round" font-family="${font}" font-size="12" font-weight="700">${label}</text>`
      );
    }
  }

  return svg.replace('</svg>', `${parts.join('')}</svg>`);
}

export interface ShowsMapRenderInput {
  bounds: ShowsMapBounds;
  pins: readonly ShowsMapPin[];
  theme: MapTheme;
  size: ShowsMapPreviewSize;
}

/** Reuse OpenFreeMap styles and tiles across shows-map previews, expiring after maxAgeMs / idleMs. */
export function showsMapRenderer(options?: { maxAgeMs?: number; idleMs?: number }) {
  const renderers = new Map<MapTheme, { promise: Promise<SVGMapRenderer>; createdAt: number }>();
  let active = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  function getRenderer(theme: MapTheme) {
    let entry = renderers.get(theme);
    if (
      entry &&
      options?.maxAgeMs !== undefined &&
      Date.now() - entry.createdAt >= options.maxAgeMs
    ) {
      renderers.delete(theme);
      entry = undefined;
    }
    if (!entry) {
      const promise = (async () => {
        const styleUrl = `${STYLES}/${theme === 'dark' ? 'dark' : 'positron'}`;
        const response = await timedFetch(styleUrl);
        if (!response.ok) {
          throw new Error(`OpenFreeMap style ${theme} returned ${response.status}`);
        }
        const style = await resolveStyle((await response.json()) as SVGMapRendererOptions['style']);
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
      entry = { promise, createdAt: Date.now() };
      const current = entry;
      promise.catch(() => {
        if (renderers.get(theme) === current) renderers.delete(theme);
      });
      renderers.set(theme, entry);
    }
    return entry;
  }

  return async function drawShowsMap({ bounds, pins, theme, size }: ShowsMapRenderInput) {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = undefined;
    }
    active++;
    try {
      const { width, height } = SHOWS_MAP_SIZES[size];
      const view = fitShowsMapView(bounds, width, height);
      const entry = getRenderer(theme);
      const renderer = await entry.promise;
      let svg: string;
      try {
        svg = await renderer.renderSVG(view);
      } catch (error) {
        if (renderers.get(theme) === entry) renderers.delete(theme);
        throw error;
      }
      const clusters = clusterPins(pins, (lonLat) => renderer.project(view, lonLat), width, height);
      const { default: sharp } = await import('sharp');
      return await sharp(Buffer.from(withShowPins(svg, clusters, theme)), { density: 108 })
        .webp({ quality: 72, effort: 5 })
        .toBuffer();
    } finally {
      active--;
      if (active === 0 && options?.idleMs !== undefined && renderers.size > 0) {
        idleTimer = setTimeout(() => {
          idleTimer = undefined;
          renderers.clear();
        }, options.idleMs);
        idleTimer.unref?.();
      }
    }
  };
}
