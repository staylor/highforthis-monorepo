import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { turns } from './turns.ts';

/** Work that's done when the test says so, and the order it was started in. */
function jobs() {
  const started: string[] = [];
  const finish: Record<string, (fails?: boolean) => void> = {};
  const job = (name: string) => () =>
    new Promise<string>((resolve, reject) => {
      started.push(name);
      finish[name] = (fails) => (fails ? reject(new Error(name)) : resolve(name));
    });
  return { started, finish, job };
}

/** Lets what a finished job hands on to start. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('turns', () => {
  it('does only so much at once, and the rest in the order it was asked for', async () => {
    const { started, finish, job } = jobs();
    const drawing = turns(2);
    assert.equal(drawing.free, true);
    const done = ['a', 'b', 'c', 'd'].map((name) => drawing.take(job(name)));
    assert.deepEqual(started, ['a', 'b']);
    assert.equal(drawing.free, false);

    finish.b();
    await settled();
    assert.deepEqual(started, ['a', 'b', 'c']);
    assert.equal(drawing.free, false);

    finish.a();
    finish.c();
    await settled();
    assert.deepEqual(started, ['a', 'b', 'c', 'd']);
    // One of the two is still at work
    assert.equal(drawing.free, true);

    finish.d();
    assert.deepEqual(await Promise.all(done), ['a', 'b', 'c', 'd']);
    assert.equal(drawing.free, true);
  });

  it('hands the turn on from work that fails', async () => {
    const { started, finish, job } = jobs();
    const drawing = turns(1);
    const failed = drawing.take(job('a'));
    const next = drawing.take(job('b'));
    finish.a(true);
    await assert.rejects(failed, /a/);
    await settled();
    assert.deepEqual(started, ['a', 'b']);
    finish.b();
    assert.equal(await next, 'b');

    // Nothing is left waiting, and nothing is counted as still at work
    const after = drawing.take(job('c'));
    assert.deepEqual(started, ['a', 'b', 'c']);
    finish.c();
    assert.equal(await after, 'c');
    assert.equal(drawing.free, true);
  });
});
