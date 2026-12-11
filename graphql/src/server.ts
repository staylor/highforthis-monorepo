import http from 'node:http';

import { ApolloServer } from '@apollo/server';
import { ApolloServerPluginCacheControlDisabled } from '@apollo/server/plugin/disabled';
import { ApolloServerPluginDrainHttpServer } from '@apollo/server/plugin/drainHttpServer';
import { createRequestListener } from 'remix/node-fetch-server';

import { createHttpLogger } from '@highforthis/shared/logger';

import { createApp, routes } from './app.ts';
import type { AppContext } from './context.ts';
import env from './env.ts';
import { errorOptions, queryLimits } from './hardening.ts';
import cronJobs from './jobs/index.ts';
import logger from './logger.ts';
import { isWordPressProbe } from './rejectWordPress.ts';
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

  await new Promise<void>((resolve) =>
    httpServer.listen({ port: GRAPHQL_PORT }, () => {
      cronJobs();
      resolve();
    })
  );
  logger.info({ port: GRAPHQL_PORT }, 'GraphQL server ready');
}

await startServer();
