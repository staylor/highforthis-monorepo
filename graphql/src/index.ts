import { startObservability } from '@highforthis/shared/observability';

try {
  startObservability({ serviceName: 'graphql' });
  await import('./server.ts');
} catch (error) {
  const { default: logger } = await import('./logger.ts');
  logger.fatal({ err: error }, 'GraphQL server failed to start');
  process.exitCode = 1;
}
