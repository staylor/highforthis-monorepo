import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';

// The OpenObserve browser SDK ships a prebuilt bundle that sets window.O2_RUM. The browser loads
// that instead of the SDK's ES modules, which the asset server would send as about 265 separate
// files, each with an import map entry on every page. The SDK version is in the URL, so the files
// can be cached for good.

const require = createRequire(import.meta.url);
const packageJson = require.resolve('@openobserve/browser-rum/package.json');
const { version } = require(packageJson) as { version: string };
const dir = join(dirname(packageJson), 'bundle');
const base = `/vendor/openobserve-rum@${version}`;

/** Where the browser loads the SDK from. */
export const openObserveScript = `${base}/openobserve-rum.js`;

/** Served URL path to file path, for the bundle and the chunks it loads on demand. */
export const openObserveBundleFiles = new Map<string, string>();
for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.js')) {
    const path = join(entry.parentPath, entry.name);
    openObserveBundleFiles.set(`${base}/${relative(dir, path).split(sep).join('/')}`, path);
  }
}
