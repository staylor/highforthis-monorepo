import http from 'node:http';

import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginCacheControlDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { createRequestListener } from 'remix/node-fetch-server';

import { createHttpLogger } from '@highforthis/shared/logger';
import { shutdownObservability } from '@highforthis/shared/observability';
import { isWordPressProbe } from '@highforthis/shared/probes';

import { createApp, routes } from './app.ts';
import type { AppContext } from './context.ts';
import db from './database/db.ts';
import env from './env.ts';
import { errorOptions, queryLimits } from './hardening.ts';
import cronJobs from './jobs/index.ts';
import logger from './logger.ts';
import resolvers from './resolvers/index.ts';
import typeDefs from './schema/index.ts';

const GRAPHQL_PORT = env.GRAPHQL_PORT;
// WordPress probes and the favicon are answered without being logged
function logged({ method, url = '/' }: http.IncomingMessage): boolean {
  let pathname: string;
  try {
    ({ pathname } = new URL(url, 'http://localhost'));
  } catch {
    return true;
  }
  const favicon = pathname === routes.favicon.href() && (method === 'GET' || method === 'HEAD');
  return !favicon && !isWordPressProbe(pathname);
}

async function startServer(): Promise<void> {
  const httpServer = http.createServer();

  const server = new ApolloServer<AppContext>({
    ...errorOptions(logger),
    // Shutdown below stops the server in its turn; Apollo's own handler would exit before the
    // scheduled imports and the database are done
    stopOnTerminationSignals: false,
    typeDefs,
    resolvers,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      // No type or field sets a cache hint, so every answer was "no-store" (createApp still
      // says so), and the plugin wrapped every field's resolver to find that out
      ApolloServerPluginCacheControlDisabled(),
    ],
  });
  server.addPlugin(queryLimits());
  await server.start();

  const httpLogger = createHttpLogger(logger);
  const listener = createRequestListener(createApp(server).fetch, {
    onError(error) {
      logger.error({ err: error }, 'Request failed');
      return new Response('Internal Server Error', { status: 500 });
    },
  });

  // pino-http works on Node's req/res, so it wraps the fetch listener instead of becoming
  // Remix middleware.
  httpServer.on('request', (req, res) => {
    if (logged(req)) {
      httpLogger(req, res);
    }
    listener(req, res);
  });

  await new Promise<void>((resolve) => httpServer.listen({ port: GRAPHQL_PORT }, resolve));
  const stopJobs = cronJobs();

  let shuttingDown = false;
  function shutdown() {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    const forceExit = setTimeout(() => process.exit(0), 10_000).unref();
    // Requests in flight and imports that are running both need the database until they finish,
    // and the telemetry goes last, so it has their spans
    void Promise.allSettled([stopJobs(), server.stop()])
      .then((results) => {
        for (const result of results) {
          if (result.status === 'rejected') {
            logger.error({ err: result.reason }, 'GraphQL server shutdown failed');
          }
        }
        return Promise.allSettled([db.close(), shutdownObservability()]);
      })
      .finally(() => {
        clearTimeout(forceExit);
        process.exit(0);
      });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  logger.info({ port: GRAPHQL_PORT }, 'GraphQL server ready');
}

await startServer();
