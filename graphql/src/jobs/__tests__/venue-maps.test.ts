import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { venues } from '#/database/tables.ts';

import {
  mapPreviewPath,
  pendingVenueMaps,
  prepareMissingVenueMaps,
  prepareVenueMaps,
} from '../venue-maps.ts';

const { all, draw, find, getBucket, save, update } = vi.hoisted(() => ({
  all: vi.fn(),
  draw: vi.fn(),
  find: vi.fn(),
  getBucket: vi.fn(),
  save: vi.fn(),
  update: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({
  default: { query: () => ({ select: () => ({ all }) }), find, update },
}));
vi.mock('#/uploads/adapter.ts', () => ({ getBucket }));
vi.mock('@highforthis/shared/venue-map', async (original) => ({
  ...(await original<typeof import('@highforthis/shared/venue-map')>()),
  venueMapRenderer: () => draw,
}));

const path = 'maps/venue/v1/40.72000,-73.99000';
const venue = { id: 'venue-1', latitude: 40.72, longitude: -73.99, mapPreviewPath: null };
const saved = { ...venue, mapPreviewPath: path };
const bytes = Buffer.from('webp');

describe('mapPreviewPath', () => {
  it('is the saved folder while the venue is still there', () => {
    expect(mapPreviewPath(saved)).toBe(path);
    expect(mapPreviewPath(venue)).toBeNull();
    expect(mapPreviewPath({ ...saved, latitude: 40.75 })).toBeNull();
    expect(mapPreviewPath({ ...saved, longitude: null })).toBeNull();
  });

  it('keeps an older drawing of the same place until the new one is saved', () => {
    const older = 'maps/venue/v0/40.72000,-73.99000';
    expect(mapPreviewPath({ ...venue, mapPreviewPath: older })).toBe(older);
  });
});

describe('preparing venue maps', () => {
  let files: Set<string>;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('NODE_ENV', 'production');
    files = new Set();
    getBucket.mockResolvedValue({
      file: (name: string) => ({
        exists: async () => [files.has(name)],
        save: async (...args: unknown[]) => {
          await save(name, ...args);
          files.add(name);
        },
      }),
    });
    draw.mockResolvedValue(bytes);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('draws both themes and records them, once for the venues in one place', async () => {
    all.mockResolvedValue([
      venue,
      { ...venue, id: 'venue-2', latitude: 40.720001 },
      { ...venue, id: 'venue-3', latitude: null },
    ]);
    await prepareMissingVenueMaps();
    expect(draw.mock.calls).toEqual([
      [40.72, -73.99, 'light'],
      [40.72, -73.99, 'dark'],
    ]);
    for (const theme of ['light', 'dark']) {
      expect(save).toHaveBeenCalledWith(`${path}/${theme}.webp`, bytes, {
        resumable: false,
        metadata: {
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
    }
    expect(update.mock.calls).toEqual(
      ['venue-1', 'venue-2'].map((id) => [venues, id, { mapPreviewPath: path }, { touch: false }])
    );
  });

  it('records previews that are in the bucket already without drawing them', async () => {
    files = new Set([`${path}/light.webp`, `${path}/dark.webp`]);
    all.mockResolvedValue([venue]);
    await prepareMissingVenueMaps();
    expect(draw).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();
  });

  it('leaves storage alone when every venue has its previews', async () => {
    all.mockResolvedValue([saved, { ...venue, latitude: null, longitude: null }]);
    await prepareMissingVenueMaps();
    expect(getBucket).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('records nothing for a venue that failed, carries on, and retries only what is missing', async () => {
    const other = { ...venue, id: 'venue-2', latitude: 40.75 };
    all.mockResolvedValue([venue, other]);
    draw.mockResolvedValueOnce(bytes).mockRejectedValueOnce(new Error('No tiles'));
    await prepareMissingVenueMaps();
    expect(update.mock.calls.map(([, id]) => id)).toEqual(['venue-2']);

    draw.mockClear();
    all.mockResolvedValue([venue]);
    await prepareMissingVenueMaps();
    expect(draw.mock.calls).toEqual([[40.72, -73.99, 'dark']]);
    expect(update.mock.calls.map(([, id]) => id)).toEqual(['venue-2', 'venue-1']);
  });

  it('draws the new place of a venue that moved, and forgets the old when it has none', async () => {
    find.mockResolvedValueOnce({ ...saved, latitude: 40.75 });
    await prepareVenueMaps('venue-1');
    const moved = 'maps/venue/v1/40.75000,-73.99000';
    expect(update).toHaveBeenLastCalledWith(
      venues,
      'venue-1',
      { mapPreviewPath: moved },
      { touch: false }
    );
    find.mockResolvedValueOnce({ ...saved, latitude: null });
    await prepareVenueMaps('venue-1');
    expect(update.mock.lastCall?.[2]).toEqual({ mapPreviewPath: null });
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('ends with the right place when a venue moves back while its map is drawn', async () => {
    files = new Set([`${path}/light.webp`, `${path}/dark.webp`]);
    let row = { ...saved, latitude: 40.75 };
    find.mockImplementation(async () => row);
    update.mockImplementation(async (_table, _id, changes) => {
      row = { ...row, ...changes };
    });
    draw.mockImplementationOnce(async () => {
      row = { ...row, latitude: 40.72 };
      void prepareVenueMaps('venue-1');
      return bytes;
    });
    await prepareVenueMaps('venue-1');
    await pendingVenueMaps();
    expect(mapPreviewPath(row)).toBe(path);
  });

  it('stops between pictures on shutdown, with nothing recorded', async () => {
    const stop = new AbortController();
    all.mockResolvedValue([venue]);
    draw.mockImplementationOnce(async () => {
      stop.abort();
      return bytes;
    });
    await prepareMissingVenueMaps(stop.signal);
    expect(draw).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
  });

  it("doesn't publish a venue saved in development", async () => {
    vi.stubEnv('NODE_ENV', 'development');
    await prepareVenueMaps('venue-1');
    expect(getBucket).not.toHaveBeenCalled();
  });
});
