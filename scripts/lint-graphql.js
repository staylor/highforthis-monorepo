import { createHash } from 'node:crypto';
import { globSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

// Lints the GraphQL in web's code and in the shared documents, which is all that ESLint does here
// (eslint.config.js). ESLint's own cache keeps it from linting a file twice, but starting it with
// graphql-eslint takes half a second. So when nothing that this check reads has changed since it
// passed, ESLint isn't started at all.

const repository = path.join(import.meta.dirname, '..');
const targets = ['web/app', 'shared/graphql'];
const options = [
  '--cache',
  '--cache-strategy=content',
  '--cache-location=./node_modules/.cache/eslint',
  '--report-unused-disable-directives',
];
const extra = process.argv.slice(2);

// A pass is kept only from a run that fails on a warning, so that it means there's nothing to say.
// A run that fixes, or that asks ESLint for anything else, always starts it.
const failsOnWarnings = /^--max-warnings[= ]0$/.test(extra.join(' '));
const onlyChecks = failsOnWarnings || extra.length === 0;

/** The passes of the last few states of the code, newest first, so going back to a branch is quick */
const kept = path.join(repository, 'node_modules/.cache/highforthis/graphql-lint.json');
const KEPT = 8;

function passes() {
  try {
    const keys = JSON.parse(readFileSync(kept, 'utf8'));
    return Array.isArray(keys) ? keys : [];
  } catch {
    // Nothing is kept yet, or a run was stopped while it wrote this
    return [];
  }
}

/**
 * A hash of all that the check reads: what it lints, the schema and documents that graphql-eslint
 * loads, both configs, the packages that are installed, and this file. Nothing where the schema or
 * the documents aren't files, since there's no telling then whether they've changed.
 */
function keyOf() {
  if (process.cwd() !== repository) return undefined;
  const config = JSON.parse(readFileSync(path.join(repository, 'graphql.config.json'), 'utf8'));
  const patterns = [config.schema, config.documents].flat();
  if (!patterns.every((pattern) => typeof pattern === 'string' && !/^\w+:\/\//.test(pattern))) {
    return undefined;
  }

  const files = new Set([
    'eslint.config.js',
    'graphql.config.json',
    'pnpm-lock.yaml',
    path.relative(repository, import.meta.filename),
  ]);
  const add = (entry) => {
    if (entry.isFile())
      files.add(path.relative(repository, path.join(entry.parentPath, entry.name)));
  };
  for (const target of targets) {
    readdirSync(path.join(repository, target), { recursive: true, withFileTypes: true }).forEach(
      add
    );
  }
  // A pattern that leaves files out only makes the hash cover more than it has to
  for (const pattern of patterns.filter((pattern) => !pattern.startsWith('!'))) {
    globSync(pattern, { cwd: repository, withFileTypes: true }).forEach(add);
  }

  const hash = createHash('sha256').update(process.version);
  for (const file of [...files].toSorted()) {
    hash.update(`\0${file}\0`).update(readFileSync(path.join(repository, file)));
  }
  return hash.digest('hex');
}

const key = onlyChecks ? keyOf() : undefined;
if (!key || !passes().includes(key)) {
  if (key && failsOnWarnings) {
    process.once('exit', (code) => {
      if (code !== 0) return;
      mkdirSync(path.dirname(kept), { recursive: true });
      writeFileSync(kept, JSON.stringify([key, ...passes()].slice(0, KEPT)));
    });
  }
  process.argv.splice(2, Infinity, ...options, ...targets, ...extra);
  await import(path.join(repository, 'node_modules/eslint/bin/eslint.js'));
}
