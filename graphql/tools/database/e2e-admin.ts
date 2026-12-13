// Creates the local admin user the end-to-end tests sign in as, or resets its password. Its
// credentials live in e2e/.env (gitignored), which this copies from e2e/.env.example when it's
// missing; an empty password is generated and saved there. With --dev (`pnpm db:admin`) it adds the
// same admin to the database `pnpm dev` uses, graphql/.env's, as the seed has no users to sign in as.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { createDatabase } from '#/database/postgres.ts';
import { newId, sessions, userRoles, users } from '#/database/tables.ts';
import { hashPassword } from '#/passwords.ts';

const envFile = fileURLToPath(new URL('../../../e2e/.env', import.meta.url));
const exampleFile = fileURLToPath(new URL('../../../e2e/.env.example', import.meta.url));

let envText = readFileSync(existsSync(envFile) ? envFile : exampleFile, 'utf8');
// Variables already set win over the file, as they do for the tests
const env = { ...parseEnv(envText), ...process.env };

const email = env.E2E_ADMIN_EMAIL?.trim() || 'e2e-admin@highforthis.test';
// A .test address can't belong to anyone, so this never resets a real account's password
if (!email.endsWith('.test')) {
  throw new Error(`E2E_ADMIN_EMAIL must be a .test address, not ${email}.`);
}
const password = env.E2E_ADMIN_PASSWORD || randomBytes(24).toString('base64url');

const dev = process.argv.includes('--dev');
const connectionString = dev ? process.env.DATABASE_URL : env.E2E_DATABASE_URL;
if (!connectionString) {
  throw new Error(
    dev
      ? 'DATABASE_URL is not set. Add it to graphql/.env or export it first.'
      : 'Run pnpm e2e:admin to select and prepare the local test database.'
  );
}
const url = new URL(connectionString);
const local = (host: string) => ['', 'localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
const params = (key: string) => url.searchParams.getAll(key).flatMap((value) => value.split(','));
if (
  !['postgresql:', 'postgres:'].includes(url.protocol) ||
  !local(url.hostname) ||
  params('host').some((host) => !local(host) && !host.startsWith('/')) ||
  params('hostaddr').some((host) => !local(host))
) {
  throw new Error(
    `Refusing to add a test admin to ${url.hostname || 'a non-local database'}; use a local PostgreSQL connection.`
  );
}

// Saves the values in e2e/.env, replacing the lines that set them
for (const [key, value] of Object.entries({
  E2E_ADMIN_EMAIL: email,
  E2E_ADMIN_PASSWORD: password,
})) {
  const line = new RegExp(`^${key}=.*$`, 'm');
  envText = line.test(envText)
    ? envText.replace(line, `${key}=${value}`)
    : `${envText.trimEnd()}\n${key}=${value}\n`;
}
writeFileSync(envFile, envText, { mode: 0o600 });

const db = createDatabase(connectionString);

try {
  const hash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .query(users)
      .upsert(
        { id: newId(), email, hash, name: 'E2E Admin' },
        { conflictTarget: ['email'], update: { hash } }
      );
    const user = await tx.findOne(users, { where: { email } });
    const userId = user!.id;
    await tx.deleteMany(sessions, { where: { userId } });
    await tx
      .query(userRoles)
      .upsert(
        { id: newId(), userId, name: 'admin' },
        { conflictTarget: ['userId', 'name'], update: {} }
      );
  });
  stdout.write(`${dev ? 'Local' : 'Test'} admin ${email} is ready; its password is in e2e/.env.\n`);
} finally {
  await db.close();
}
