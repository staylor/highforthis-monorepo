import { startObservability } from '@highforthis/shared/observability';

try {
  startObservability({ serviceName: 'graphql' });
  await import('./server');
} catch (error) {
  const { default: logger } = await import('./logger');
  logger.fatal({ err: error }, 'GraphQL server failed to start');
  process.exitCode = 1;
}
