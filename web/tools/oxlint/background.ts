import { workerData, type MessagePort } from 'node:worker_threads';

import { API } from 'typescript/sync';

import { readCache } from './cache.ts';
import { findIn } from './find.ts';
import type { UnusedFields } from './unused-fields.ts';
import { web } from './web.ts';

// Finds an app's unused fields off the main linting thread: in a worker thread for a cold CLI run,
// or in a persistent child process for the editor (plugin.ts).

export interface Found {
  root: string;
  /** Nothing where the code couldn't be looked at, as when a new query has no types yet */
  unused?: UnusedFields;
}

export interface WorkerJob {
  root: string;
  /** `0`: starting, `1`: TypeScript spawned, `2`: result posted */
  state: Int32Array;
  port: MessagePort;
}

export type WorkerAnswer =
  | { unused: UnusedFields; error?: undefined }
  | { error: string; unused?: undefined };

if (workerData) {
  const { root, state, port } = workerData as WorkerJob;
  try {
    using api = new API();
    Atomics.store(state, 0, 1);
    Atomics.notify(state, 0);
    const answer: WorkerAnswer = { unused: findIn(api, root) };
    port.postMessage(answer);
  } catch (error) {
    const answer: WorkerAnswer = {
      error: error instanceof Error ? error.message : String(error),
    };
    port.postMessage(answer);
  } finally {
    port.close();
    Atomics.store(state, 0, 2);
    Atomics.notify(state, 0);
  }
} else {
  // Keep one TypeScript server warm across saves in the editor
  const api = new API();

  process.on('message', (root: string) => {
    const found: Found = { root, unused: findForEditor(api, root) };
    // The editor may have closed by now, which leaves nobody to tell
    process.send?.(found, undefined, {}, () => {});
  });
}

function findForEditor(api: API, root: string) {
  try {
    if (root === web) {
      const cached = readCache();
      if (cached.unused) return cached.unused;
      const unused = findIn(api, root);
      cached.save(unused);
      return unused;
    }
    return findIn(api, root);
  } catch {
    return undefined;
  }
}
