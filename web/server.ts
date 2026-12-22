import * as http from 'node:http';

import { createRequestListener, type ClientAddress } from 'remix/node-fetch-server';

import { createHttpLogger } from '@highforthis/shared/logger';
import { startObservability } from '@highforthis/shared/observability';
import { isProbe } from '@highforthis/shared/probes';

const observability = startObservability({ serviceName: 'web' });

const { assertSessionSecret } = await import('./app/lib/admin/session.ts');
assertSessionSecret();
const { assets } = await import('./app/assets.ts');
const { router } = await import('./app/router.ts');
const { rememberClientAddress } = await import('./app/lib/client.ts');
const { logger } = await import('./app/lib/logger.ts');
const { keepShowsMapDrawn } = await import('./app/actions/shows/map-ahead.ts');
const { compressVendorFiles } = await import('./app/middleware/app.ts');

const httpLogger = createHttpLogger(logger);

const port = Number.parseInt(process.env.PORT || process.env.SERVER_PORT || '3000', 10);
const hmrProxyPort = process.env.HMR_PROXY_PORT
  ? Number.parseInt(process.env.HMR_PROXY_PORT, 10)
  : null;
const isHmr = process.env.REMIX_NODE_HMR === '1';
// On Railway, requests arrive through its edge, which terminates HTTPS and replaces any
// X-Forwarded-Proto, -Host and -For the client sent. Trusting them gives requests their
// https:// URL, which keeps redirects on https and lets the admin's form posts pass sameOrigin().
const behindRailway = Boolean(process.env.RAILWAY_ENVIRONMENT_NAME);

// The router doesn't see the client's address, so it's kept beside the request for the sign-in
// rate limits.
const listener = createRequestListener(
  (request: Request, client: ClientAddress) => {
    rememberClientAddress(request, client.address);
    return router.fetch(request);
  },
  {
    trustProxy: isHmr || behindRailway,
    onError(error) {
      logger.error({ err: error }, 'Request failed');
      return new Response('Internal Server Error', { status: 500 });
    },
  }
);

// Scanners' probes are answered 403 without being logged
function logged({ url = '/' }: http.IncomingMessage): boolean {
  try {
    return !isProbe(new URL(url, 'http://localhost').pathname);
  } catch {
    return true;
  }
}

// pino-http works on Node's req/res, so it wraps the fetch listener instead of
// becoming Remix middleware.
const server = http.createServer((req, res) => {
  // Railway's edge overwrites X-Forwarded-* and X-Real-IP, not RFC 7239 Forwarded, which the
  // request listener reads first when trustProxy is on.
  if (behindRailway) {
    delete req.headers.forwarded;
  }
  if (logged(req)) {
    httpLogger(req, res);
  }
  listener(req, res);
});

server.listen(port, () => {
  if (isHmr) {
    import('remix/node-hmr/runtime')
      .then((nodeHmr) => nodeHmr.emitServerReady())
      .catch((error) => logger.error({ err: error }, 'HMR runtime failed to load'));
  }
  logger.info({ port: hmrProxyPort ?? port }, 'Web server ready');
  if (process.env.NODE_ENV === 'production') {
    compressVendorFiles().catch((error) =>
      logger.warn({ err: error }, 'Could not compress the vendor files')
    );
  }
  // Only on the live site: elsewhere, such as in the end-to-end tests, a preview is drawn when it's
  // asked for
  if (behindRailway) void keepShowsMapDrawn();
});

let shuttingDown = false;

function shutdown() {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  // Requests in flight finish and idle keep-alive sockets close now. A stuck socket can't hold up
  // a deploy for longer than the fallback.
  const forceExit = setTimeout(() => process.exit(0), 10_000).unref();
  server.close(() => {
    void Promise.allSettled([assets.close(), observability.shutdown()]).finally(() => {
      clearTimeout(forceExit);
      process.exit(0);
    });
  });
  server.closeIdleConnections();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
