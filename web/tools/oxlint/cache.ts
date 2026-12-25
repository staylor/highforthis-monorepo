import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, type Dirent } from 'node:fs';
import path from 'node:path';

import type { UnusedFields } from './unused-fields.ts';
import { repository } from './web.ts';

// Keeps what web's unused fields were, since looking for them takes a few seconds and most runs of
// lint are over code they've been found for. It's beside ESLint's cache, and just as safe to delete.

/** The answers for the last few states of the code, newest first, so going back to a branch is quick */
type Cached = { key: string; unused: [file: string, fields: string[]][] }[];

const KEPT = 8;

/** A hash of all that the answer depends on: web's code, the types it uses, and the rule itself */
function keyOf(root: string) {
  const web = path.join(root, 'web');
  const shared = path.join(root, 'shared');
  const codeFolders = [
    path.join(web, 'app'),
    path.join(shared, 'src'),
    path.join(shared, 'strings'),
    import.meta.dirname,
  ];

  const configFiles = [
    path.join(web, 'tsconfig.json'),
    path.join(web, 'package.json'),
    path.join(shared, 'tsconfig.json'),
    path.join(shared, 'package.json'),
    path.join(root, 'pnpm-lock.yaml'),
  ];

  const hash = createHash('sha256');
  const add = (file: string) => hash.update(`${file}\0`).update(readFileSync(file)).update('\0');
  for (const folder of codeFolders) {
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter(isCode)
      .map(({ name, parentPath }) => path.join(parentPath, name))
      .toSorted()
      .forEach(add);
  }
  configFiles.forEach(add);
  return hash.digest('hex');
}

/** Whether TypeScript may read a file for the check. Tests and fixtures aren't part of it. */
const isCode = (entry: Dirent) =>
  entry.isFile() &&
  /\.(?:[jt]sx?|[cm][jt]s|json)$/i.test(entry.name) &&
  !/\.(test|fixtures)\./.test(entry.name);

/** Web's unused fields as they were found for this code before, if they have been */
export function readCache(root = repository) {
  const cache = path.join(root, 'node_modules/.cache/highforthis/unused-fields.json');

  const key = keyOf(root);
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
      const rest = cached.filter((entry) => entry.key !== key);
      const entry = { key, unused: [...unused].map(([file, fields]) => [file, [...fields]]) };
      mkdirSync(path.dirname(cache), { recursive: true });
      writeFileSync(cache, JSON.stringify([entry, ...rest].slice(0, KEPT)));
    },
  };
}
