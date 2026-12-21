import { beforeEach, describe, expect, it, vi } from 'vitest';

import { backfillVenueMaps, mapPreviewPath, prepareVenueMaps } from '../venue-maps.ts';

const { all, draw, getFiles, save } = vi.hoisted(() => ({
  all: vi.fn(),
  draw: vi.fn(),
  getFiles: vi.fn(),
  save: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({
  default: { query: () => ({ select: () => ({ all }) }) },
}));
vi.mock('#/uploads/adapter.ts', () => ({
  getBucket: async () => ({
    getFiles,
    file: (name: string) => ({ save: (...args: unknown[]) => save(name, ...args) }),
  }),
}));
vi.mock('@highforthis/shared/venue-map', async (original) => ({
  ...(await original<typeof import('@highforthis/shared/venue-map')>()),
  venueMapRenderer: () => draw,
}));

const place = { latitude: 40.72, longitude: -73.99 };
const path = 'maps/venue/v1/40.72000,-73.99000';
const light = `${path}/light.webp`;
const dark = `${path}/dark.webp`;
const bytes = Buffer.from('webp');

describe('venue map previews', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getFiles.mockResolvedValue([[]]);
    all.mockResolvedValue([place]);
    draw.mockResolvedValue(bytes);
  });

  it('draws each missing theme once, sharing a pair across venues and deployments', async () => {
    all.mockResolvedValue([place, { ...place, latitude: 40.720001 }, { ...place, latitude: null }]);
    await backfillVenueMaps();
    expect(getFiles).toHaveBeenCalledWith(expect.objectContaining({ prefix: 'maps/venue/v1/' }));
    expect(draw.mock.calls).toEqual([
      [40.72, -73.99, 'light'],
      [40.72, -73.99, 'dark'],
    ]);
    for (const file of [light, dark]) {
      expect(save).toHaveBeenCalledWith(file, bytes, {
        resumable: false,
        metadata: {
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        },
        preconditionOpts: { ifGenerationMatch: 0 },
      });
    }
    expect(mapPreviewPath(place)).toBe(path);
    expect(mapPreviewPath({ ...place, longitude: null })).toBeNull();

    getFiles.mockResolvedValue([[{ name: light }, { name: dark }]]);
    await backfillVenueMaps();
    await prepareVenueMaps(place);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('does not publish a partial pair and retries only the missing theme', async () => {
    save.mockRejectedValueOnce(new Error('Bucket unavailable'));
    await backfillVenueMaps();
    expect(mapPreviewPath(place)).toBeNull();
    getFiles.mockResolvedValue([[{ name: dark }]]);
    await backfillVenueMaps();
    expect(draw).toHaveBeenCalledTimes(3);
    expect(draw).toHaveBeenLastCalledWith(40.72, -73.99, 'light');
    expect(mapPreviewPath(place)).toBe(path);
  });

  it('prepares a move once across concurrent saves and keeps the previous images', async () => {
    getFiles.mockResolvedValue([[{ name: light }, { name: dark }]]);
    await backfillVenueMaps();
    const moved = { ...place, latitude: 40.75 };
    expect(mapPreviewPath(moved)).toBeNull();
    // Another instance wrote the first image while this one was drawing it.
    save.mockRejectedValueOnce(Object.assign(new Error('Already exists'), { code: 412 }));
    await Promise.all([prepareVenueMaps(moved), prepareVenueMaps(moved)]);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(mapPreviewPath(moved)).toBe('maps/venue/v1/40.75000,-73.99000');
    expect(mapPreviewPath(place)).toBe(path);
  });

  it('keeps known previews if the bucket cannot be listed and skips unplaced venues', async () => {
    getFiles.mockResolvedValueOnce([[{ name: light }, { name: dark }]]);
    await backfillVenueMaps();
    getFiles.mockRejectedValueOnce(new Error('No connection'));
    await backfillVenueMaps();
    await prepareVenueMaps({ latitude: null, longitude: null });
    expect(draw).not.toHaveBeenCalled();
    expect(mapPreviewPath(place)).toBe(path);
  });

  it('stops between images when aborted during a backfill', async () => {
    const first = { latitude: 40.71, longitude: -73.99 };
    const second = { latitude: 40.76, longitude: -73.98 };
    all.mockResolvedValue([first, second]);
    const stop = new AbortController();
    draw.mockImplementationOnce(async () => {
      stop.abort();
      return bytes;
    });
    await backfillVenueMaps(stop.signal);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw).toHaveBeenCalledWith(40.71, -73.99, 'light');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('retries after a startup bucket listing failure and cancels retries on abort', async () => {
    vi.useFakeTimers();
    try {
      vi.resetModules();
      const fresh = await import('../venue-maps.ts');
      const stop = new AbortController();
      getFiles
        .mockRejectedValueOnce(new Error('Transient GCS failure'))
        .mockResolvedValueOnce([[{ name: light }, { name: dark }]]);

      await fresh.backfillVenueMaps(stop.signal);
      expect(fresh.mapPreviewPath(place)).toBeNull();
      expect(getFiles).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(30_000);
      await fresh.pendingVenueMaps();
      expect(getFiles).toHaveBeenCalledTimes(2);
      expect(fresh.mapPreviewPath(place)).toBe(path);

      // A failure that is aborted before its backoff expires does not retry again
      vi.resetModules();
      const aborted = await import('../venue-maps.ts');
      const cancel = new AbortController();
      getFiles.mockRejectedValueOnce(new Error('Still down'));
      await aborted.backfillVenueMaps(cancel.signal);
      cancel.abort();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(getFiles).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});
