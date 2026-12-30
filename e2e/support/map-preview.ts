import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { root } from './env.ts';

/** Only a successful seed that changed a row has anything to undo. */
export function seedMapPreview(database: string, out?: string) {
  const tsxLoader = ['remix', 'node-tsx'].join('/');
  const run = (...args: string[]) =>
    execFileSync('node', ['--import', tsxLoader, 'tools/database/seed-map-preview.ts', ...args], {
      cwd: path.join(root, 'graphql'),
      env: { ...process.env, E2E_DATABASE_URL: database },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim();

  const change = out ? run('--out', out) : run();
  return () => {
    if (change) run('--restore', change);
  };
}
