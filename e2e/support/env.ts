import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const root = fileURLToPath(new URL('../../', import.meta.url));

// The signed-in session the setup project saves for the other tests
export const authFile = fileURLToPath(new URL('../.auth/admin.json', import.meta.url));

// e2e/.env holds the test admin's credentials (see .env.example). Variables already set win.
const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

// Ports of their own, so the tests' servers don't clash with `pnpm dev`
export const ports = { web: 3200, graphql: 3202 };
export const webUrl = `http://localhost:${ports.web}`;
export const graphqlUrl = `http://localhost:${ports.graphql}`;

/** The test admin's email and password, from e2e/.env. */
export function credentials() {
  const { E2E_ADMIN_EMAIL: email, E2E_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) {
    throw new Error('No test admin credentials: run `pnpm e2e:admin` to create e2e/.env.');
  }
  return { email, password };
}

/** A test database on the local cluster, or the explicitly configured E2E database. */
export function databaseUrl(name = 'highforthis_e2e') {
  const graphqlEnv = new URL('../../graphql/.env', import.meta.url);
  const configured = process.env.E2E_DATABASE_URL;
  const connection =
    configured ||
    process.env.DATABASE_URL ||
    (existsSync(graphqlEnv) && parseEnv(readFileSync(graphqlEnv, 'utf8')).DATABASE_URL);
  if (!connection) return undefined;
  const url = new URL(connection);
  const local = (host: string) => ['', 'localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
  const params = (key: string) => url.searchParams.getAll(key).flatMap((value) => value.split(','));
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    !local(url.hostname) ||
    params('host').some((host) => !local(host) && !host.startsWith('/')) ||
    params('hostaddr').some((host) => !local(host)) ||
    url.searchParams.has('dbname')
  ) {
    throw new Error('Use a local PostgreSQL connection for the end-to-end tests.');
  }
  if (!configured) url.pathname = '/' + name;
  return url.href;
}
