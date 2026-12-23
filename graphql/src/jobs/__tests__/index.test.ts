import { afterEach, describe, expect, it, vi } from 'vitest';

import jobs from '../index.ts';
import shows from '../shows.ts';
import { pendingVenueMaps, prepareMissingVenueMaps } from '../venue-maps.ts';
import youtube from '../youtube.ts';

vi.mock('../shows.ts', () => ({ default: vi.fn() }));
vi.mock('../venue-maps.ts', async (original) => ({
  ...(await original<typeof import('../venue-maps.ts')>()),
  prepareMissingVenueMaps: vi.fn(),
  pendingVenueMaps: vi.fn(),
}));
vi.mock('../youtube.ts', () => ({ default: vi.fn() }));

describe('scheduled jobs', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it('prepares missing venue maps on production startup and retries at 3:15 in New York', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T08:14:59Z'));
    vi.mocked(prepareMissingVenueMaps).mockResolvedValue();
    const stop = jobs();
    expect(prepareMissingVenueMaps).toHaveBeenCalledOnce();
    const signal = vi.mocked(prepareMissingVenueMaps).mock.calls[0][0];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(prepareMissingVenueMaps).toHaveBeenCalledTimes(2);
    expect(vi.mocked(prepareMissingVenueMaps).mock.calls[1][0]).toBe(signal);

    const running = Promise.withResolvers<void>();
    vi.mocked(pendingVenueMaps).mockReturnValue(running.promise);
    const drained = vi.fn();
    const stopping = stop().then(drained);
    expect(signal?.aborted).toBeTruthy();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(drained).not.toHaveBeenCalled();
    running.resolve();
    await stopping;
    expect(drained).toHaveBeenCalledOnce();
  });

  it('never writes previews for a development database', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.useFakeTimers();
    const stop = jobs();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1_000);
    expect(prepareMissingVenueMaps).not.toHaveBeenCalled();
    await stop();
  });

  it('stops scheduling and waits for both active jobs before shutdown completes', async () => {
    vi.useFakeTimers();
    // Both jobs run at midnight in New York.
    vi.setSystemTime(new Date('2026-01-01T04:59:59Z'));
    const showRun = Promise.withResolvers<void>();
    const youtubeRun = Promise.withResolvers<void>();
    vi.mocked(shows).mockReturnValue(showRun.promise);
    vi.mocked(youtube).mockReturnValue(youtubeRun.promise);
    const stop = jobs();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(shows).toHaveBeenCalledOnce();
    expect(youtube).toHaveBeenCalledOnce();

    const drained = vi.fn();
    const stopping = stop().then(drained);
    showRun.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(drained).not.toHaveBeenCalled();
    youtubeRun.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    await stopping;

    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1_000);
    expect(shows).toHaveBeenCalledOnce();
    expect(youtube).toHaveBeenCalledOnce();
  });
});
