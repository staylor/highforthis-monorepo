import { createLogger } from '@highforthis/shared/logger';

/** The server's logger, which every module logs through */
const logger = createLogger({ serviceName: 'graphql' });

export default logger;
