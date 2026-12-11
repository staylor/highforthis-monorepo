import { createLogger } from '@highforthis/shared/logger';

/**
 * The server's logger. Sharing one instance avoids creating separate Pino and OpenTelemetry
 * streams for every module.
 */
const logger = createLogger({ serviceName: 'graphql' });

export default logger;
