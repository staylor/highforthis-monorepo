import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cached, refreshed } from '../cache';

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const times = { ttlMs: HOUR, retryMs: MINUTE };

const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

describe('refreshed', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for the first load of a key, then answers from it without loading again', async () => {
    const load = vi.fn(async () => 'first');

    await expect(refreshed('fresh', times, load)).resolves.toBe('first');
    later(HOUR - 1);
    await expect(refreshed('fresh', times, load)).resolves.toBe('first');

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('answers with what it has while a value past its time reloads', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('old')
      .mockResolvedValueOnce('new');
    await refreshed('stale', times, load);

    later(HOUR);

    await expect(refreshed('stale', times, load)).resolves.toBe('old');
    await expect(refreshed('stale', times, load)).resolves.toBe('new');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('keeps what it has when a reload fails, and waits before trying again', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('kept')
      .mockRejectedValue(new Error('unavailable'));
    await refreshed('outage', times, load);

    later(HOUR);
    await expect(refreshed('outage', times, load)).resolves.toBe('kept');
    await expect(refreshed('outage', times, load)).resolves.toBe('kept');
    expect(load).toHaveBeenCalledTimes(2);

    later(MINUTE);
    await expect(refreshed('outage', times, load)).resolves.toBe('kept');
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('rejects a key that has never loaded, and waits before trying again', async () => {
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockResolvedValue('recovered');

    await expect(refreshed('cold', times, load)).rejects.toThrow('unavailable');
    await expect(refreshed('cold', times, load)).rejects.toThrow('unavailable');
    expect(load).toHaveBeenCalledTimes(1);

    later(MINUTE);
    await expect(refreshed('cold', times, load)).resolves.toBe('recovered');
  });

  it('counts a null it loaded as a value', async () => {
    const load = vi.fn(async () => null);

    await expect(refreshed('missing', times, load)).resolves.toBeNull();
    await expect(refreshed('missing', times, load)).resolves.toBeNull();

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('evicts the least-recently-used key once maxEntries is reached', async () => {
    const loadA = vi.fn(async () => 'a');
    const loadB = vi.fn(async () => 'b');
    const loadC = vi.fn(async () => 'c');

    await refreshed('evict-a', { ...times, maxEntries: 2 }, loadA);
    await refreshed('evict-b', { ...times, maxEntries: 2 }, loadB);
    // Touch A so B becomes the least-recently-used key
    await refreshed('evict-a', { ...times, maxEntries: 2 }, loadA);
    await refreshed('evict-c', { ...times, maxEntries: 2 }, loadC);

    await refreshed('evict-a', { ...times, maxEntries: 2 }, loadA);
    await refreshed('evict-b', { ...times, maxEntries: 2 }, loadB);

    expect(loadA).toHaveBeenCalledTimes(1);
    expect(loadB).toHaveBeenCalledTimes(2);
    expect(loadC).toHaveBeenCalledTimes(1);
  });
});

describe('cached', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('evicts expired and oldest entries once maxEntries is reached', async () => {
    const load1 = vi.fn(async () => 'one');
    const load2 = vi.fn(async () => 'two');
    const load3 = vi.fn(async () => 'three');

    await expect(cached('cap-1', MINUTE, load1, 2)).resolves.toBe('one');
    await expect(cached('cap-2', MINUTE, load2, 2)).resolves.toBe('two');
    // Touch cap-1 so cap-2 is evicted when cap-3 arrives
    await expect(cached('cap-1', MINUTE, load1, 2)).resolves.toBe('one');
    await expect(cached('cap-3', MINUTE, load3, 2)).resolves.toBe('three');

    await expect(cached('cap-1', MINUTE, load1, 2)).resolves.toBe('one');
    await expect(cached('cap-2', MINUTE, load2, 2)).resolves.toBe('two');

    expect(load1).toHaveBeenCalledTimes(1);
    expect(load2).toHaveBeenCalledTimes(2);
    expect(load3).toHaveBeenCalledTimes(1);
  });
});
