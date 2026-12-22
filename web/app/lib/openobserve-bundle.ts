import { createRequire } from 'node:module';

// The OpenObserve browser SDK ships a prebuilt bundle that sets window.O2_RUM. The browser loads
// that instead of the SDK's ES modules, which the asset server would send as about 200 separate
// files, each with an import map entry on every page. The SDK version is in the URL, so the file
// can be cached for good.

const require = createRequire(import.meta.url);
const { version } = require('@openobserve/browser-rum-slim/package.json') as { version: string };

/** Where the browser loads the SDK from. */
export const openObserveScript = `/vendor/openobserve-rum@${version}/openobserve-rum-slim.js`;

/** The file served there. */
export const openObserveFile =
  require.resolve('@openobserve/browser-rum-slim/bundle/openobserve-rum-slim.js');
