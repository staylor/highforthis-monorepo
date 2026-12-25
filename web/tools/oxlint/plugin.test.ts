import { fork, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MessageChannel, receiveMessageOnPort, Worker } from 'node:worker_threads';

import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import type { Found, WorkerAnswer, WorkerJob } from './background.ts';
import { readCache } from './cache.ts';
import { makeApp } from './test-app.ts';

const repository = path.join(import.meta.dirname, '../../..');

/** What oxlint reports in an app with a query for shows, with each place it's in */
function lint(...app: Parameters<typeof makeApp>) {
  using made = makeApp(...app);
  const config = path.join(made.root, '.oxlintrc.json');
  writeFileSync(
    config,
    JSON.stringify({
      categories: { correctness: 'off' },
      jsPlugins: [path.join(import.meta.dirname, 'plugin.ts')],
      rules: { 'highforthis/unused-fields': 'error' },
    })
  );
  const { stdout } = spawnSync(
    process.execPath,
    [path.join(repository, 'node_modules/oxlint/bin/oxlint'), '-c', config, '--format=json'],
    { cwd: made.root, encoding: 'utf8' }
  );
  const { diagnostics } = JSON.parse(stdout) as {
    diagnostics: {
      filename: string;
      message: string;
      labels: { span: { line: number; column: number; length: number } }[];
    }[];
  };
  return diagnostics.map(({ filename, labels: [{ span }], message }) => ({
    at: `${filename}:${span.line}:${span.column}`,
    length: span.length,
    field: /Nothing reads (.*?)\. Take/.exec(message)?.[1] ?? message,
  }));
}

const code = `
  export const titles = (await load()).shows?.edges.map(({ node }) => node.title);
`;

describe('highforthis/unused-fields', () => {
  it('reports a field nothing reads where it is in the file', () => {
    assert.deepEqual(lint(code, { fields: 'title\nurl' }), [
      { at: 'app/page.ts:11:1', length: 3, field: 'Shows: shows.edges.node.url' },
    ]);
  });

  it('leaves a field with a keep-unused comment above it', () => {
    assert.deepEqual(lint(code, { fields: 'title\n# keep-unused: for the app\nurl' }), []);
  });

  it('leaves the fields in one with a keep-unused comment above it', () => {
    assert.deepEqual(lint(code, { above: '# keep-unused: for the app' }), []);
  });

  it('invalidates a cached result when a JavaScript consumer changes', () => {
    using made = makeApp(code);
    const root = path.dirname(made.root);
    mkdirSync(path.join(root, 'shared/src'), { recursive: true });
    mkdirSync(path.join(root, 'shared/strings'));
    for (const file of ['shared/tsconfig.json', 'shared/package.json', 'pnpm-lock.yaml']) {
      writeFileSync(path.join(root, file), '{}');
    }

    const consumer = path.join(made.root, 'app/consumer.js');
    writeFileSync(consumer, 'export const label = show => show.title;');
    readCache(root).save(new Map());
    assert.deepEqual(readCache(root).unused, new Map());
    writeFileSync(consumer, 'export const label = show => show.url;');
    assert.equal(readCache(root).unused, undefined);
  });

  it('finds unused fields in the background worker and editor process', async () => {
    using made = makeApp(code, { fields: 'title\nurl' });
    const backgroundFile = path.join(import.meta.dirname, 'background.ts');
    const page = path.join(made.root, 'app/page.ts');

    const state = new Int32Array(new SharedArrayBuffer(4));
    const { port1, port2 } = new MessageChannel();
    const workerData: WorkerJob = { root: made.root, state, port: port2 };
    const worker = new Worker(backgroundFile, { workerData, transferList: [port2] });
    const done = Atomics.waitAsync(state, 0, 0);
    if (done.async) await done.value;
    const finished = Atomics.waitAsync(state, 0, 1);
    if (finished.async) await finished.value;
    const workerAnswer = receiveMessageOnPort(port1)?.message as WorkerAnswer | undefined;
    port1.close();
    await worker.terminate();
    assert.deepEqual([...(workerAnswer?.unused?.get(page) ?? [])], ['Shows: shows.edges.node.url']);

    const child = fork(backgroundFile, { execArgv: [], serialization: 'advanced' });
    try {
      const found = await new Promise<Found>((resolve) => {
        child.once('message', (message: Found) => resolve(message));
        child.send(made.root);
      });
      assert.equal(found.root, made.root);
      assert.deepEqual([...(found.unused?.get(page) ?? [])], ['Shows: shows.edges.node.url']);
    } finally {
      child.kill();
    }
  });
});
