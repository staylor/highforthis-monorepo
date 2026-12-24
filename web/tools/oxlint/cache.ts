import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { UnusedFields } from './unused-fields.ts';

// Keeps what web's unused fields were, since looking for them takes a few seconds and most runs of
// lint are over the same code as the last. It's beside ESLint's cache, and just as safe to delete.

export const web = path.join(import.meta.dirname, '../..');
const repository = path.dirname(web);
const cache = path.join(repository, 'node_modules/.cache/highforthis/unused-fields.json');

interface Cached {
  key: string;
  /** Each file and its unused fields */
  unused: [string, string[]][];
}

/** A hash of all that the answer depends on: web's code, the types it uses, and the rule itself */
function keyOf() {
  const hash = createHash('sha256');
  const add = (file: string) => hash.update(`${file}\0`).update(readFileSync(file)).update('\0');
  for (const folder of [
    path.join(web, 'app'),
    path.join(repository, 'shared/dist'),
    import.meta.dirname,
  ]) {
    // Without a build of shared, its types are missing for TypeScript too
    if (!existsSync(folder)) continue;
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map(({ name, parentPath }) => path.join(parentPath, name))
      .toSorted()
      .forEach(add);
  }
  [
    path.join(web, 'tsconfig.json'),
    path.join(web, 'package.json'),
    path.join(repository, 'pnpm-lock.yaml'),
  ].forEach(add);
  return hash.digest('hex');
}

/** Web's unused fields as of the last run, if nothing they depend on has changed */
export function readCache() {
  const key = keyOf();
  let unused: UnusedFields | undefined;
  try {
    const cached = JSON.parse(readFileSync(cache, 'utf8')) as Cached;
    if (cached.key === key) {
      unused = new Map(cached.unused.map(([file, fields]) => [file, new Set(fields)]));
    }
  } catch {
    // There's no cache yet, or a run was stopped while it wrote one
  }
  return {
    unused,
    save(found: UnusedFields) {
      const saved: Cached = {
        key,
        unused: [...found].map(([file, fields]) => [file, [...fields]]),
      };
      mkdirSync(path.dirname(cache), { recursive: true });
      writeFileSync(cache, JSON.stringify(saved));
    },
  };
}
