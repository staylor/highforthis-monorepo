import { randomUUID } from 'node:crypto';
import {
  existsSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { userInfo } from 'node:os';
import { parseEnv } from 'node:util';

const port = process.argv[2];
const path = 'graphql/.env';
const template = readFileSync(`${path}.example`, 'utf8').replace('your-macos-username', () =>
  encodeURIComponent(userInfo().username)
);
const existing = existsSync(path) ? readFileSync(path, 'utf8') : undefined;
let contents = existing ?? template;

if (port) {
  const value = parseEnv(contents).DATABASE_URL;
  const url = new URL(value || parseEnv(template).DATABASE_URL);
  const localPostgres =
    ['postgres:', 'postgresql:'].includes(url.protocol) &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname.toLowerCase());
  if (localPostgres && (!value || (url.port || '5432') !== port)) {
    url.port = port;
    if (!value) {
      contents += `\nDATABASE_URL="${url.href}"\n`;
    } else {
      // Edit the assignment in place to preserve quoting, comments and unrelated settings.
      contents = contents.replace(/^[ \t]*(?:export[ \t]+)?DATABASE_URL[ \t]*=.*$/gm, (line) =>
        line.replace(value, () => url.href)
      );
    }
    if (parseEnv(contents).DATABASE_URL !== url.href) {
      throw new Error(`Could not set the PostgreSQL port in ${path}.`);
    }
  }
}

if (contents !== existing) {
  // Replace the complete file atomically, including when .env is a symlink.
  const target = existing === undefined ? path : realpathSync(path);
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, contents, {
      flag: 'wx',
      mode: existing === undefined ? 0o600 : statSync(target).mode,
    });
    renameSync(temp, target);
  } finally {
    rmSync(temp, { force: true });
  }
  console.log(`${existing === undefined ? 'Created' : 'Updated'} ${path}`);
}
