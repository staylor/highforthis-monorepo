import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createRateLimiter } from './rate-limit.ts';

function clock() {
  const time = { now: 1_000 };
  return { time, now: () => time.now };
}

describe('createRateLimiter', () => {
  it('allows the limit in a window, then refuses until the window ends', () => {
    const { time, now } = clock();
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000, now });

    assert.equal(limiter.attempt('a'), true);
    assert.equal(limiter.isLimited('a'), false);
    assert.equal(limiter.attempt('a'), true);
    assert.equal(limiter.isLimited('a'), true);
    assert.equal(limiter.attempt('a'), false);
    assert.equal(limiter.retryAfter('a'), 60);
    assert.equal(limiter.attempt('b'), true, 'each key counts on its own');

    time.now += 60_000;
    assert.equal(limiter.isLimited('a'), false);
    assert.equal(limiter.retryAfter('a'), 0);
    assert.equal(limiter.attempt('a'), true);
  });

  it('forgets a key that is reset', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    limiter.attempt('a');
    assert.equal(limiter.isLimited('a'), true);
    limiter.reset('a');
    assert.equal(limiter.isLimited('a'), false);
  });

  // Made-up keys, such as emails, would otherwise push a key at its limit out, and its count would
  // start again
  it('keeps a key at its limit while there are keys under theirs to drop', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000, maxKeys: 3 });
    limiter.attempt('target');
    limiter.attempt('target');
    limiter.attempt('made-up-1');
    limiter.attempt('made-up-2');

    limiter.attempt('made-up-3');

    assert.equal(limiter.isLimited('target'), true, 'its count is kept');
    assert.equal(limiter.attempt('made-up-2'), true);
    assert.equal(limiter.isLimited('made-up-2'), true, 'the oldest under its limit went instead');
  });

  it('keeps at most maxKeys, dropping the oldest when every key is at its limit', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    limiter.attempt('first');
    limiter.attempt('second');
    limiter.attempt('third');
    assert.equal(limiter.isLimited('first'), false, 'the oldest key was dropped');
    assert.equal(limiter.isLimited('second'), true);
    assert.equal(limiter.isLimited('third'), true);
  });
});
