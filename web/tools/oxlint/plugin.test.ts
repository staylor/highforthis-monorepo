import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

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
});
