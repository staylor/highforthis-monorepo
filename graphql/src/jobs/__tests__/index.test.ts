import { afterEach, describe, expect, it, vi } from 'vitest';

import jobs from '../index.ts';
import shows from '../shows.ts';
import youtube from '../youtube.ts';

vi.mock('../shows.ts', () => ({ default: vi.fn() }));
vi.mock('../youtube.ts', () => ({ default: vi.fn() }));

describe('scheduled jobs', () => {
  afterEach(() => {
    vi.useRealTimers();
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
