import { createLogger } from '@highforthis/shared/logger';

import env from '#/env';

import { createDatabase } from './postgres';

const logger = createLogger({ serviceName: 'graphql' });

/**
 * The server's pool keeps 10 connections and opens up to 20. pg's own closes one after 10 idle
 * seconds and stops at 10, while pages come in bursts with minutes between them, and each asks
 * for several connections at once. On a day of production's traces (2026-12-03), a quarter of
 * the requests had to open a connection, about 20 ms each time, and six pages in ten had a query
 * wait for one. Replaying that day against these settings took the average request from 25 ms
 * to 15.
 *
 * A connection that stays open can lose its other end unnoticed, so TCP checks on the idle ones,
 * and one that fails leaves the pool (see `createPool`).
 */
const settings = { min: 10, max: 20, keepAlive: true, keepAliveInitialDelayMillis: 30_000 };

// The server's database, through remix/data-table
const db = createDatabase(
  env.DATABASE_URL,
  (error) => logger.warn({ err: error }, 'An idle database connection failed'),
  settings
);

export default db;
