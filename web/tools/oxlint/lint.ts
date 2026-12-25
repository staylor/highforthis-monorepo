import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';

import { readCache } from './cache.ts';
import { repository, web } from './web.ts';

// This command only checks, never fixes. With no unused fields to report, oxlint runs without the
// rule (oxlint.config.ts). When it isn't known whether there are any, oxlint runs that way while
// the fields are looked for, and its output is kept if none are found. Otherwise it runs again
// with the rule, so that places, suppression comments and exit status come from oxlint.
const cli = path.join(repository, 'node_modules/oxlint/bin/oxlint');
const args = ['--report-unused-disable-directives-severity=error', '--deny-warnings'];

interface Run {
  /** Whether there are unused fields for the rule to report */
  reports: boolean;
  /** Whether the fields are being looked for while this runs */
  alongside?: boolean;
}

function lint({ reports, alongside = false }: Run) {
  return new Promise<{ output: Buffer[]; code: number }>((resolve, reject) => {
    // A run alongside shares the machine with TypeScript, GraphQL and the formatter.
    // It finishes first even with a quarter of the CPUs. Any other run uses them all.
    const threads = Math.max(1, Math.floor(availableParallelism() / 4));
    const child = fork(cli, alongside ? [...args, `--threads=${threads}`] : args, {
      silent: true,
      env: reports
        ? process.env
        : { ...process.env, HIGHFORTHIS_NO_UNUSED_FIELDS: String(process.pid) },
    });
    const output: Buffer[] = [];
    child.stdout?.on('data', (data) => output.push(data));
    child.stderr?.on('data', (data) => output.push(data));
    child.once('error', reject);
    child.once('close', (code) => resolve({ output, code: code ?? 1 }));
  });
}

/**
 * Runs oxlint in this process. A run over code that's been looked at has nothing else to do here,
 * and starting another process for oxlint would only add to it.
 */
async function lintHere(reports: boolean) {
  if (!reports) process.env.HIGHFORTHIS_NO_UNUSED_FIELDS = String(process.pid);
  process.argv.splice(2, Infinity, ...args);
  await import(path.join(repository, 'node_modules/oxlint/dist/cli.js'));
}

async function check() {
  const cache = readCache();
  if (cache.unused) return lintHere(cache.unused.size > 0);
  const [result, unused] = await Promise.all([
    lint({ reports: false, alongside: true }),
    checkFields(),
  ]);
  cache.save(unused);
  return unused.size ? lint({ reports: true }) : result;
}

async function checkFields() {
  const [{ API }, { findIn }] = await Promise.all([import('typescript/sync'), import('./find.ts')]);
  // The native TypeScript process builds one large program and exits. Let it collect
  // less often while building it, respecting any Go runtime budget set by the caller.
  process.env.GOGC ??= '400';
  using api = new API();
  return findIn(api, web);
}

const ran = await check();
if (ran) {
  process.stdout.write(Buffer.concat(ran.output));
  process.exitCode = ran.code;
}
