import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import type { SiteTFunction } from '#/lib/i18n.ts';
import type { MapWords } from '#/ui/public/map.tsx';

// MapLibre draws the site's maps. Like the OpenObserve SDKs (openobserve-bundles.ts), the browser
// loads its prebuilt files as they are, and only once there's a map to draw: the asset server
// would add it to every page's import map. The version is in the URL, so the files can be cached
// for good.

const require = createRequire(import.meta.url);
const packageJson = require.resolve('maplibre-gl/package.json');
const { version } = require(packageJson) as { version: string };
const base = `/vendor/maplibre-gl@${version}`;

/** Where the browser loads MapLibre and its styles from. */
export const mapLibrary = {
  script: `${base}/maplibre-gl.mjs`,
  stylesheet: `${base}/maplibre-gl.css`,
};

/** Translated labels shared by every MapLibre map on the site. */
export function mapWords(t: SiteTFunction, map: string): MapWords {
  return {
    map,
    zoomIn: t('map.zoomIn'),
    zoomOut: t('map.zoomOut'),
    credits: t('map.credits'),
    scroll: t('map.scroll'),
    scrollOnMac: t('map.scrollOnMac'),
    twoFingers: t('map.twoFingers'),
    close: t('map.close'),
    attribution: t('map.attribution'),
    openMapTiles: t('map.openMapTiles'),
  };
}

// The script finds its worker beside it
const files = ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'];

/** Served URL path to file path, for each of them. */
export const mapLibraryFiles = new Map(
  files.map((file) => [`${base}/${file}`, join(dirname(packageJson), 'dist', file)])
);
