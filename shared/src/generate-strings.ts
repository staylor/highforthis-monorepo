// Writes each platform's strings from shared/strings/catalog.json: `pnpm strings`. With --check
// it writes nothing, and fails when a file isn't what the catalog makes of it.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { generate, orphanPaths, problems, type Catalog } from './string-catalog.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const check = process.argv.includes('--check');

const catalog: Catalog = JSON.parse(
  readFileSync(join(root, 'shared/strings/catalog.json'), 'utf8')
);
const found = problems(catalog);
if (found.length > 0) {
  console.error(found.join('\n'));
  console.error(`\n${found.length} to fix in shared/strings/catalog.json`);
  process.exit(1);
}

const read = (path: string) => readFileSync(join(root, path), 'utf8');
const files = generate(catalog, read);
const listDir = (dir: string) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir)) : []);
const stale: string[] = [];
for (const [path, contents] of files) {
  const file = join(root, path);
  if (existsSync(file) && readFileSync(file, 'utf8') === contents) {
    continue;
  }
  stale.push(path);
  if (!check) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
}
for (const path of orphanPaths(files, listDir, read)) {
  stale.push(path);
  if (!check) {
    const file = join(root, path);
    rmSync(file);
    if (readdirSync(dirname(file)).length === 0) {
      rmdirSync(dirname(file));
    }
  }
}

if (stale.length === 0) {
  console.log('Every strings file is what the catalog makes of it.');
} else if (check) {
  console.error(stale.join('\n'));
  console.error('\nThese are not what the catalog makes of them. Run pnpm strings.');
  process.exit(1);
} else {
  console.log(`Wrote\n${stale.join('\n')}`);
}
