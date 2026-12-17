import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// MapLibre draws the map of the shows. Like the OpenObserve SDKs (openobserve-bundles.ts), the
// browser loads its prebuilt files as they are, and only once there's a map to draw: the asset
// server would add it to every page's import map. The version is in the URL, so the files can be
// cached for good.

const require = createRequire(import.meta.url);
const packageJson = require.resolve('maplibre-gl/package.json');
const { version } = require(packageJson) as { version: string };
const base = `/vendor/maplibre-gl@${version}`;

/** Where the browser loads MapLibre and its styles from. */
export const mapLibrary = {
  script: `${base}/maplibre-gl.mjs`,
  stylesheet: `${base}/maplibre-gl.css`,
};

// The script finds its worker beside it
const files = ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'];

/** Served URL path to file path, for each of them. */
export const mapLibraryFiles = new Map(
  files.map((file) => [`${base}/${file}`, join(dirname(packageJson), 'dist', file)])
);
