import { afterEach, describe, expect, it, vi } from 'vitest';

import jobs from '../index.ts';
import {
  pendingMaps,
  preparePlacesMaps,
  prepareShowsMap,
  setMapsAbortSignal,
} from '../shows-map.ts';
import shows from '../shows.ts';
import { pendingVenueMaps, prepareMissingVenueMaps } from '../venue-maps.ts';
import { prepareVideoPosters } from '../video-posters.ts';
import { importVideos } from '../videos.ts';
import youtube, { type VideoImport } from '../youtube.ts';

vi.mock('../shows-map.ts', () => ({
  pendingMaps: vi.fn(),
  preparePlacesMaps: vi.fn(),
  prepareShowsMap: vi.fn(),
  setMapsAbortSignal: vi.fn(),
}));
vi.mock('../shows.ts', () => ({ default: vi.fn() }));
vi.mock('../venue-maps.ts', async (original) => ({
  ...(await original<typeof import('../venue-maps.ts')>()),
  prepareMissingVenueMaps: vi.fn(),
  pendingVenueMaps: vi.fn(),
}));
vi.mock('../video-posters.ts', () => ({ prepareVideoPosters: vi.fn() }));
vi.mock('../youtube.ts', () => ({ default: vi.fn() }));

const result: VideoImport = { added: 0, removed: 0, complete: true };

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

  it("looks at the shows' and places' maps on production startup and every five minutes, one at a time", async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:01:00Z'));
    const startup = Promise.withResolvers<void>();
    vi.mocked(prepareShowsMap).mockReturnValueOnce(startup.promise);
    const stop = jobs();
    expect(prepareShowsMap).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(prepareShowsMap).toHaveBeenCalledOnce();
    expect(preparePlacesMaps).not.toHaveBeenCalled();
    startup.resolve();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(prepareShowsMap).toHaveBeenCalledTimes(2);
    expect(preparePlacesMaps).toHaveBeenCalledTimes(2);

    const [signal] = vi.mocked(prepareShowsMap).mock.calls[0];
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(setMapsAbortSignal).toHaveBeenCalledExactlyOnceWith(signal);
    expect(signal?.aborted).toBe(false);
    const inFlight = Promise.withResolvers<void>();
    vi.mocked(pendingMaps).mockReturnValue(inFlight.promise);
    const drained = vi.fn();
    const stopping = stop().then(drained);
    expect(signal?.aborted).toBeTruthy();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(drained).not.toHaveBeenCalled();
    inFlight.resolve();
    await stopping;
    expect(drained).toHaveBeenCalledOnce();
  });

  it("still updates the places' maps when the shows' map fails", async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.useFakeTimers();
    vi.mocked(prepareShowsMap).mockRejectedValueOnce(new Error('No tiles'));
    vi.mocked(preparePlacesMaps).mockResolvedValue();
    const stop = jobs();
    await vi.advanceTimersByTimeAsync(0);
    expect(prepareShowsMap).toHaveBeenCalledOnce();
    expect(preparePlacesMaps).toHaveBeenCalledOnce();
    await stop();
  });

  it('saves video posters on production startup and after each import, one run at a time', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T04:59:59Z'));
    const imported = Promise.withResolvers<VideoImport>();
    vi.mocked(youtube).mockReturnValue(imported.promise);
    const startup = Promise.withResolvers<void>();
    const afterImport = Promise.withResolvers<void>();
    vi.mocked(prepareVideoPosters)
      .mockReturnValueOnce(startup.promise)
      .mockReturnValueOnce(afterImport.promise);
    const stop = jobs();
    expect(prepareVideoPosters).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(youtube).toHaveBeenCalledOnce();
    expect(prepareVideoPosters).toHaveBeenCalledOnce();
    imported.resolve(result);
    await vi.advanceTimersByTimeAsync(0);
    // The post-import run waits for the startup run instead of overlapping it.
    expect(prepareVideoPosters).toHaveBeenCalledOnce();
    startup.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(prepareVideoPosters).toHaveBeenCalledTimes(2);

    const [signal] = vi.mocked(prepareVideoPosters).mock.calls[0];
    const drained = vi.fn();
    const stopping = stop().then(drained);
    expect(signal.aborted).toBeTruthy();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(drained).not.toHaveBeenCalled();
    afterImport.resolve();
    await vi.advanceTimersByTimeAsync(1_000);
    await stopping;
  });

  it('never writes pictures for a development database', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.useFakeTimers();
    const stop = jobs();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1_000);
    expect(youtube).toHaveBeenCalled();
    expect(prepareVideoPosters).not.toHaveBeenCalled();
    expect(prepareMissingVenueMaps).not.toHaveBeenCalled();
    expect(prepareShowsMap).not.toHaveBeenCalled();
    await stop();
  });

  it('stops scheduling and waits for both active jobs before shutdown completes', async () => {
    vi.useFakeTimers();
    // Both jobs run at midnight in New York.
    vi.setSystemTime(new Date('2026-01-01T04:59:59Z'));
    const showRun = Promise.withResolvers<void>();
    const youtubeRun = Promise.withResolvers<VideoImport>();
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
    youtubeRun.resolve(result);
    await vi.advanceTimersByTimeAsync(1_000);
    await stopping;

    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1_000);
    expect(shows).toHaveBeenCalledOnce();
    expect(youtube).toHaveBeenCalledOnce();
  });

  // No scheduled run is going, so only the wait for the button's work holds the shutdown up
  it("waits for an import that the admin's button started before shutdown completes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T12:01:00Z'));
    const running = Promise.withResolvers<VideoImport>();
    vi.mocked(youtube).mockReturnValue(running.promise);
    const stop = jobs();
    const pressed = importVideos();
    await vi.advanceTimersByTimeAsync(0);
    expect(youtube).toHaveBeenCalledOnce();

    const drained = vi.fn();
    const stopping = stop().then(drained);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(drained).not.toHaveBeenCalled();
    running.resolve(result);
    await expect(pressed).resolves.toEqual(result);
    await stopping;
    expect(drained).toHaveBeenCalledOnce();
  });
});
