import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { refreshed } from '../cache.ts';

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
});
