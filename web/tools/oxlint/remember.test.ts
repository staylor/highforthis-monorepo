import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { Context, CreateRule } from '@oxlint/plugins';
import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { quietFilesIn, rememberingQuietFiles } from './remember.ts';

/** A rule that reports each file with `bad` in it, and counts the files it's run on */
function makeRule() {
  const ran: string[] = [];
  const rule: CreateRule = {
    create(context) {
      ran.push(context.filename);
      return {
        'Program:exit'(node) {
          if (context.sourceCode.text.includes('bad')) context.report({ node, message: 'Bad' });
        },
      };
    },
  };
  return { rule, ran };
}

/** Lints a file as oxlint does: makes the rule's visitor, then walks to the end of the file */
function lint(rule: CreateRule, filename: string, text: string, options: unknown[] = []) {
  const reports: string[] = [];
  // oxlint's context can't be changed
  const context = Object.freeze({
    filename,
    options,
    settings: {},
    sourceCode: { text },
    report: ({ message }: { message: string }) => reports.push(message),
  }) as unknown as Context;
  const visitor = rule.create(context);
  visitor['Program:exit']?.call(visitor, {} as never);
  return reports;
}

function setUp() {
  const folder = mkdtempSync(path.join(tmpdir(), 'quiet-files-'));
  const file = path.join(folder, 'kept/quiet-files.json');
  const { rule, ran } = makeRule();
  const open = (versions = 'v1') => {
    const quiet = quietFilesIn(file, versions);
    const plugin = rememberingQuietFiles('example', { rules: { rule } }, () => quiet);
    return { quiet, rule: plugin.rules.rule as CreateRule };
  };
  return { open, ran, [Symbol.dispose]: () => rmSync(folder, { recursive: true }) };
}

describe('rememberingQuietFiles', () => {
  it('keeps the name it is given and the rules of the plugin', () => {
    using made = setUp();
    const { rule } = makeRule();
    const plugin = rememberingQuietFiles('example', { rules: { one: rule, two: rule } });
    assert.equal(plugin.meta?.name, 'example');
    assert.deepEqual(Object.keys(plugin.rules), ['one', 'two']);
    assert.deepEqual(made.ran, []);
  });

  it("doesn't run a rule again on a file it had nothing to say about", () => {
    using made = setUp();
    const { rule } = made.open();
    assert.deepEqual(lint(rule, 'a.tsx', 'good'), []);
    assert.deepEqual(lint(rule, 'a.tsx', 'good'), []);
    assert.deepEqual(made.ran, ['a.tsx']);
  });

  it('runs a rule each time on a file with a report', () => {
    using made = setUp();
    const { rule } = made.open();
    assert.deepEqual(lint(rule, 'a.tsx', 'bad'), ['Bad']);
    assert.deepEqual(lint(rule, 'a.tsx', 'bad'), ['Bad']);
    assert.deepEqual(made.ran, ['a.tsx', 'a.tsx']);
  });

  it('runs a rule again when the file, its name or the options change', () => {
    using made = setUp();
    const { rule } = made.open();
    lint(rule, 'a.tsx', 'good');
    assert.deepEqual(lint(rule, 'a.tsx', 'good, then bad'), ['Bad']);
    lint(rule, 'b.tsx', 'good');
    lint(rule, 'a.tsx', 'good', [{ mode: 'all' }]);
    assert.deepEqual(made.ran, ['a.tsx', 'a.tsx', 'b.tsx', 'a.tsx']);
  });

  it('remembers between runs, until the installed packages change', () => {
    using made = setUp();
    const first = made.open();
    lint(first.rule, 'a.tsx', 'good');
    first.quiet.save();

    lint(made.open().rule, 'a.tsx', 'good');
    assert.deepEqual(made.ran, ['a.tsx']);

    lint(made.open('v2').rule, 'a.tsx', 'good');
    assert.deepEqual(made.ran, ['a.tsx', 'a.tsx']);
  });
});
