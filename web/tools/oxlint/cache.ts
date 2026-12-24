import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, type Dirent } from 'node:fs';
import path from 'node:path';

import type { UnusedFields } from './unused-fields.ts';
import { repository, shared, web } from './web.ts';

// Keeps what web's unused fields were, since looking for them takes a few seconds and most runs of
// lint are over code they've been found for. It's beside ESLint's cache, and just as safe to delete.

const cache = path.join(repository, 'node_modules/.cache/highforthis/unused-fields.json');

/** The answers for the last few states of the code, newest first, so going back to a branch is quick */
type Cached = { key: string; unused: [file: string, fields: string[]][] }[];

const KEPT = 8;

/** A hash of all that the answer depends on: web's code, the types it uses, and the rule itself */
function keyOf() {
  const hash = createHash('sha256');
  const add = (file: string) => hash.update(`${file}\0`).update(readFileSync(file)).update('\0');
  for (const folder of [path.join(web, 'app'), shared, import.meta.dirname]) {
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(isCode)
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

/** Whether TypeScript may read a file. What's installed is covered by the lockfile. */
const isCode = ({ name, parentPath }: Dirent) =>
  /\.(tsx?|json)$/.test(name) && !/\/(node_modules|dist)(\/|$)/.test(parentPath);

/** Web's unused fields as they were found for this code before, if they have been */
export function readCache() {
  const key = keyOf();
  let cached: Cached = [];
  try {
    const kept: unknown = JSON.parse(readFileSync(cache, 'utf8'));
    // An earlier version of this kept one answer, not a list of them
    if (Array.isArray(kept)) cached = kept as Cached;
  } catch {
    // There's no cache yet, or a run was stopped while it wrote one
  }
  const found = cached.find((entry) => entry.key === key);
  return {
    unused: found && new Map(found.unused.map(([file, fields]) => [file, new Set(fields)])),
    save(unused: UnusedFields) {
      const entry = { key, unused: [...unused].map(([file, fields]) => [file, [...fields]]) };
      mkdirSync(path.dirname(cache), { recursive: true });
      writeFileSync(cache, JSON.stringify([entry, ...cached].slice(0, KEPT)));
    },
  };
}
