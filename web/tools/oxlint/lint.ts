import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';

import { readCache } from './cache.ts';
import { repository, web } from './web.ts';

// This command only checks, never fixes. Let oxlint run its other rules while we find unused
// fields. Keep its output only if there really are no field reports. Otherwise run it again
// with the findings so locations, suppression comments and exit status come from oxlint.
const cli = path.join(repository, 'node_modules/oxlint/bin/oxlint');
const args = ['--report-unused-disable-directives-severity=error', '--deny-warnings'];

function lint(checking: boolean) {
  return new Promise<{ output: Buffer[]; code: number }>((resolve, reject) => {
    // The speculative run shares the machine with TypeScript, GraphQL and the formatter.
    // It finishes first even with a quarter of the CPUs. A warm run uses them all.
    const threads = Math.max(1, Math.floor(availableParallelism() / 4));
    const child = fork(cli, checking ? [...args, `--threads=${threads}`] : args, {
      silent: true,
      env: checking
        ? { ...process.env, HIGHFORTHIS_CHECKING_FIELDS: String(process.pid) }
        : process.env,
    });
    const output: Buffer[] = [];
    child.stdout?.on('data', (data) => output.push(data));
    child.stderr?.on('data', (data) => output.push(data));
    child.once('error', reject);
    child.once('close', (code) => resolve({ output, code: code ?? 1 }));
  });
}

async function check() {
  const cache = readCache();
  if (cache.unused) return lint(false);
  const [result, unused] = await Promise.all([lint(true), checkFields()]);
  cache.save(unused);
  return unused.size ? lint(false) : result;
}

async function checkFields() {
  const [{ API }, { findIn }] = await Promise.all([import('typescript/sync'), import('./find.ts')]);
  // The native TypeScript process builds one large program and exits. Let it collect
  // less often while building it, respecting any Go runtime budget set by the caller.
  process.env.GOGC ??= '200';
  using api = new API();
  return findIn(api, web);
}

const { output, code } = await check();
process.stdout.write(Buffer.concat(output));
process.exitCode = code;
