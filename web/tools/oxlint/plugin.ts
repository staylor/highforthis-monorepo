import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

import { definePlugin, defineRule } from '@oxlint/plugins';

import type { Found } from './background.ts';
import { readCache } from './cache.ts';
import { documentsIn, fieldsIn, type Field } from './documents.ts';
import type { UnusedFields } from './unused-fields.ts';
import { repository, web } from './web.ts';

// Our own rules for oxlint. Its plugins see one file at a time and no types, so what a rule needs
// of the whole app comes from TypeScript (types.ts), once for all of the app's files.

/** An editor's oxlint, which stays open while the app changes */
const inEditor = process.argv.includes('--lsp');

// Lint runs in the repository or in web. The rule's own tests run it on apps in other folders.
const cache =
  inEditor || path.relative(repository, process.cwd()).startsWith('..') ? undefined : readCache();

// Both start with the plugin, before there's a file to lint. Once oxlint has set aside the memory
// it lints in, many times what most computers have, the system won't let it start a program.
const find = inEditor || cache?.unused ? undefined : await startTypeScript();
const background = inEditor
  ? fork(path.join(import.meta.dirname, 'background.ts'), {
      // Sends the Map as it is, rather than as JSON
      serialization: 'advanced',
    })
  : undefined;

/**
 * TypeScript and the code that asks it about an app are loaded only by a run that has to look at
 * one. Most runs are over code that's been looked at before, and loading these takes a while.
 */
async function startTypeScript() {
  const [{ API }, { findIn }] = await Promise.all([import('typescript/sync'), import('./find.ts')]);
  const api = new API();
  return (root: string) => findIn(api, root);
}

/** The comment, on a line of its own above a field, that keeps one the rule is wrong about */
const KEEP = /^\s*#\s*keep-unused\b/;

const unusedFields = defineRule({
  meta: {
    type: 'suggestion',
    docs: { description: 'Disallow fields in gql queries and fragments that no code reads' },
  },
  create(context) {
    const root = rootOf(context.filename);
    if (!root) return {};
    if (background) refresh(background, root);
    return {
      TaggedTemplateExpression({ quasi, tag }) {
        if (tag.type !== 'Identifier' || tag.name !== 'gql') return;
        const unused = (inEditor ? latest(root) : analyze(root)).get(context.filename);
        if (!unused) return;
        const { sourceCode } = context;
        const start = quasi.range[0] + 1;
        const text = sourceCode.text.slice(start, quasi.range[1] - 1);
        const placeOf = ({ node }: Field) => ({
          start: sourceCode.getLocFromIndex(start + (node.loc?.start ?? 0)),
          end: sourceCode.getLocFromIndex(start + (node.name.loc?.end ?? 0)),
        });
        // A field that's kept keeps the fields in it
        const isKept = (field: Field) => KEEP.test(sourceCode.lines[placeOf(field).start.line - 2]);
        for (const document of parsed(text)) {
          for (const field of fieldsIn(document, (parent) => !isKept(parent))) {
            if (unused.has(field.path) && !isKept(field)) {
              context.report({
                loc: placeOf(field),
                message:
                  `Nothing reads ${field.path}. Take it out and run pnpm codegen, or say why it ` +
                  'stays in a comment above it: # keep-unused: …',
              });
            }
          }
        }
      },
    };
  },
});

/** A document someone is still typing may not parse yet */
function parsed(text: string) {
  try {
    return documentsIn(text);
  } catch (error) {
    if (inEditor) return [];
    throw error;
  }
}

/** The folder of the app a file is in, which has its tsconfig.json */
function rootOf(file: string) {
  const [root, inside] = file.split(`${path.sep}app${path.sep}`, 2);
  return inside && existsSync(path.join(root, 'tsconfig.json')) ? root : undefined;
}

function look(root: string): UnusedFields {
  if (root === web && cache?.unused) return cache.unused;
  if (!find) throw new Error(`${root} isn't the app this run started for`);
  const unused = find(root);
  if (root === web) cache?.save(unused);
  return unused;
}

const analyses = new Map<string, () => UnusedFields>();

/** The app's unused fields, or the error there was in finding them, for each file that asks */
function analyze(root: string) {
  let analysis = analyses.get(root);
  if (!analysis) {
    try {
      const unused = look(root);
      analysis = () => unused;
    } catch (error) {
      analysis = () => {
        throw error;
      };
    }
    analyses.set(root, analysis);
  }
  return analysis();
}

// An editor can't wait for the whole app each time it lints a file. So another process looks at the
// app when something in it is saved (background.ts), and the editor shows what that last found.

interface Look {
  /** When the app last changed, as of this look at it */
  changed: number;
  isOver: boolean;
  unused: UnusedFields;
}

const looks = new Map<string, Look>();

const latest = (root: string): UnusedFields => looks.get(root)?.unused ?? new Map();

function refresh(process: ChildProcess, root: string) {
  const last = looks.get(root);
  if (last && !last.isOver) return;
  const changed = lastChange(path.join(root, 'app'));
  if (changed === last?.changed) return;
  looks.set(root, { changed, isOver: false, unused: latest(root) });
  process.send(root);
}

background?.on('message', ({ root, unused }: Found) => {
  const look = looks.get(root);
  if (look) looks.set(root, { ...look, isOver: true, unused: unused ?? look.unused });
});
// It ends with the editor's oxlint, which doesn't wait for it
background?.unref();
background?.channel?.unref();

/** When a file in a folder was last saved */
const lastChange = (folder: string) =>
  Math.max(
    ...readdirSync(folder, { recursive: true, withFileTypes: true }).map(
      ({ name, parentPath }) => statSync(path.join(parentPath, name)).mtimeMs
    )
  );

export default definePlugin({
  meta: { name: 'highforthis' },
  rules: { 'unused-fields': unusedFields },
});
