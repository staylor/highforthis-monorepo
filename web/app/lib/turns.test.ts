import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { turns, WaitedTooLong } from './turns.ts';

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
    const loading = turns(2);
    assert.equal(loading.free, true);
    const done = ['a', 'b', 'c', 'd'].map((name) => loading.take(job(name), 1000));
    assert.deepEqual(started, ['a', 'b']);
    assert.equal(loading.free, false);

    finish.b();
    await settled();
    assert.deepEqual(started, ['a', 'b', 'c']);
    assert.equal(loading.free, false);

    finish.a();
    finish.c();
    await settled();
    assert.deepEqual(started, ['a', 'b', 'c', 'd']);
    // One of the two is still at work
    assert.equal(loading.free, true);

    finish.d();
    assert.deepEqual(await Promise.all(done), ['a', 'b', 'c', 'd']);
    assert.equal(loading.free, true);
  });

  it('hands the turn on from work that fails', async () => {
    const { started, finish, job } = jobs();
    const loading = turns(1);
    const failed = loading.take(job('a'), 1000);
    const next = loading.take(job('b'), 1000);
    finish.a(true);
    await assert.rejects(failed, /a/);
    await settled();
    assert.deepEqual(started, ['a', 'b']);
    finish.b();
    assert.equal(await next, 'b');

    // Nothing is left waiting, and nothing is counted as still at work
    const after = loading.take(job('c'), 1000);
    assert.deepEqual(started, ['a', 'b', 'c']);
    finish.c();
    assert.equal(await after, 'c');
    assert.equal(loading.free, true);
  });

  it('gives up on work that waits too long, and passes it over', async (t) => {
    const timers = t.useFakeTimers();
    const { started, finish, job } = jobs();
    const loading = turns(1);
    const first = loading.take(job('a'), 1000);
    const late = assert.rejects(loading.take(job('b'), 1000), WaitedTooLong);
    timers.advance(600);
    const next = loading.take(job('c'), 1000);
    timers.advance(600);
    await late;
    assert.deepEqual(started, ['a']);

    finish.a();
    assert.equal(await first, 'a');
    assert.deepEqual(started, ['a', 'c']);
    // Work that has its turn can take as long as it needs
    timers.advance(5000);
    finish.c();
    assert.equal(await next, 'c');
    assert.equal(loading.free, true);
  });
});
