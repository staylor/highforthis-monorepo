import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Context, CreateRule, Plugin, Rule } from '@oxlint/plugins';

import { repository } from './web.ts';

// One of oxlint's JS rules sees a file at a time and no types. So what it says about a file depends
// only on the file, the rule's options and settings, and the packages that are installed. A file
// that a rule had nothing to say about is remembered here, and the rule isn't run on it again until
// one of those changes. Running a rule means reading the file's syntax tree in JavaScript, which is
// most of what these rules cost. A file with a report is never remembered, so what's reported, the
// comments that suppress it and the fixes all still come from the rule.

const KEPT = 4000;

/** A hash of the packages that are installed, and of how this file remembers */
function versionsNow() {
  const hash = createHash('sha256');
  for (const name of [path.join(repository, 'pnpm-lock.yaml'), import.meta.filename]) {
    hash.update(readFileSync(name)).update('\0');
  }
  return hash.digest('hex');
}

/** The files that rules had nothing to say about, kept in `file` between runs */
export function quietFilesIn(file: string, versions = versionsNow()) {
  // Each is a hash of all that a rule can see of a file. The newest are last.
  let quiet = new Set<string>();
  try {
    const kept = JSON.parse(readFileSync(file, 'utf8')) as { versions: string; quiet: string[] };
    if (kept.versions === versions) quiet = new Set(kept.quiet);
  } catch {
    // Nothing is kept yet, or a run was stopped while it wrote this
  }
  let added = false;
  return {
    has: (key: string) => quiet.has(key),
    add(key: string) {
      quiet.add(key);
      added = true;
    },
    save() {
      if (!added) return;
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ versions, quiet: [...quiet].slice(-KEPT) }));
      added = false;
    },
  };
}

type QuietFiles = ReturnType<typeof quietFilesIn>;

let ours: QuietFiles | undefined;

/** This repository's, beside the other caches of lint, and kept when oxlint is done */
function ourQuietFiles() {
  if (!ours) {
    const quiet = quietFilesIn(
      path.join(repository, 'node_modules/.cache/highforthis/quiet-files.json')
    );
    process.once('exit', () => {
      try {
        quiet.save();
      } catch {
        // Nothing is lost but the time the rules take on the next run
      }
    });
    ours = quiet;
  }
  return ours;
}

/**
 * A context that tells when the rule reports, and is the rule's own in every other way. oxlint's
 * context can't be changed, and a proxy of it can't give another `report` than it has, so this is a
 * proxy of nothing that reads all the rest from the context.
 */
function watching(context: Context, onReport: () => void) {
  const report: Context['report'] = (...args) => {
    onReport();
    context.report(...args);
  };
  return new Proxy({} as Context, {
    get(_, key) {
      if (key === 'report') return report;
      const value: unknown = Reflect.get(context, key, context);
      return typeof value === 'function' ? value.bind(context) : value;
    },
    has: (_, key) => key in context,
  });
}

function remembering(id: string, rule: CreateRule, quiet: () => QuietFiles): CreateRule {
  return {
    ...rule,
    create(context) {
      const key = createHash('sha256')
        .update(`${id}\0${context.filename}\0`)
        .update(`${JSON.stringify([context.options, context.settings])}\0`)
        .update(context.sourceCode.text)
        .digest('base64');
      if (quiet().has(key)) return {};
      let reported = false;
      const visitor = rule.create(watching(context, () => (reported = true)));
      const atEnd = visitor['Program:exit'];
      return {
        ...visitor,
        'Program:exit'(node) {
          atEnd?.call(this, node);
          if (!reported) quiet().add(key);
        },
      };
    },
  };
}

/** Whether a rule is made anew for each file, as ESLint's are, and not once for them all */
const runsEachFile = (rule: Rule): rule is CreateRule =>
  !('createOnce' in rule) && typeof rule.create === 'function';

/**
 * A plugin by the name of another, with the other's rules. A rule isn't run on a file that it had
 * nothing to say about the last time.
 */
export function rememberingQuietFiles(
  name: string,
  plugin: { rules?: object },
  quiet = ourQuietFiles
): Plugin {
  // ESLint's types for a rule and oxlint's differ, though oxlint runs either
  const rules = Object.entries(plugin.rules ?? {}) as [string, Rule][];
  return {
    meta: { name },
    rules: Object.fromEntries(
      rules.map(([rule, value]) => [
        rule,
        runsEachFile(value) ? remembering(`${name}/${rule}`, value, quiet) : value,
      ])
    ),
  };
}
