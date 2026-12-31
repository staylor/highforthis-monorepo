import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import videoResolvers from '#/resolvers/Video.ts';

import { prepareVideoPosters } from '../video-posters.ts';
import { importVideos, pendingVideos, setVideosAbortSignal } from '../videos.ts';
import youtube, { type VideoImport } from '../youtube.ts';

vi.mock('#/database/db.ts', () => ({ default: {} }));
vi.mock('../video-posters.ts', () => ({ prepareVideoPosters: vi.fn(), posterPath: vi.fn() }));
vi.mock('../youtube.ts', () => ({ default: vi.fn() }));

const result: VideoImport = { added: 1, removed: 0, complete: true };
const pressButton = () => videoResolvers.Mutation.importVideos();

describe('importing videos', () => {
  let shutdown: AbortController;

  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.mocked(youtube).mockResolvedValue(result);
    vi.mocked(prepareVideoPosters).mockResolvedValue();
    shutdown = new AbortController();
    setVideosAbortSignal(shutdown.signal);
  });

  afterEach(async () => {
    await pendingVideos();
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it('runs one import at a time, and another for each that was asked for', async () => {
    const first = Promise.withResolvers<VideoImport>();
    vi.mocked(youtube).mockReturnValueOnce(first.promise);
    const scheduled = importVideos();
    const pressed = pressButton();
    await vi.waitFor(() => expect(youtube).toHaveBeenCalledOnce());

    first.resolve({ ...result, added: 0 });

    await expect(scheduled).resolves.toMatchObject({ added: 0 });
    await expect(pressed).resolves.toEqual(result);
    expect(youtube).toHaveBeenCalledTimes(2);
  });

  it('imports again after an import that failed', async () => {
    vi.mocked(youtube).mockRejectedValueOnce(new Error('No database'));
    await expect(importVideos()).rejects.toThrow('No database');
    await expect(importVideos()).resolves.toEqual(result);
  });

  it('answers the admin before the posters are saved, which shutdown waits for', async () => {
    const saving = Promise.withResolvers<void>();
    vi.mocked(prepareVideoPosters).mockReturnValue(saving.promise);

    await expect(pressButton()).resolves.toEqual(result);

    const drained = vi.fn();
    const pending = pendingVideos().then(drained);
    await vi.waitFor(() =>
      expect(prepareVideoPosters).toHaveBeenCalledExactlyOnceWith(shutdown.signal)
    );
    expect(drained).not.toHaveBeenCalled();
    saving.resolve();
    await pending;
  });

  it.each([
    ['in development', () => vi.stubEnv('NODE_ENV', 'development')],
    ['once the server is stopping', () => shutdown.abort()],
  ])('saves no posters %s', async (_, arrange) => {
    arrange();
    await pressButton();
    await pendingVideos();
    expect(prepareVideoPosters).not.toHaveBeenCalled();
  });
});
