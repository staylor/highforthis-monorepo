import { and, eq, isNull, type Predicate } from 'remix/data-table';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { venues } from '#/database/tables.ts';

import {
  mapPreviewPath,
  pendingVenueMaps,
  prepareMissingVenueMaps,
  prepareVenueMaps,
} from '../venue-maps.ts';

const { all, draw, find, getBucket, save, updateMany } = vi.hoisted(() => ({
  all: vi.fn(),
  draw: vi.fn(),
  find: vi.fn(),
  getBucket: vi.fn(),
  save: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({
  default: { query: () => ({ select: () => ({ all }) }), find, updateMany },
}));
vi.mock('#/uploads/adapter.ts', async (original) => ({
  ...(await original<typeof import('#/uploads/adapter.ts')>()),
  getBucket,
}));
vi.mock('@highforthis/shared/venue-map', async (original) => ({
  ...(await original<typeof import('@highforthis/shared/venue-map')>()),
  venueMapRenderer: () => draw,
}));

function matchesWhere(row: Record<string, unknown>, predicate: Predicate<string>): boolean {
  if (predicate.type === 'logical' && predicate.operator === 'and') {
    return predicate.predicates.every((child) => matchesWhere(row, child));
  }
  if (predicate.type === 'comparison' && predicate.operator === 'eq') {
    return row[predicate.column] === predicate.value;
  }
  if (predicate.type === 'null' && predicate.operator === 'isNull') {
    return row[predicate.column] === null;
  }
  return false;
}

function updatedIds() {
  return updateMany.mock.calls.map(([, , options]) => {
    const predicate = options.where as { predicates: { column: string; value: unknown }[] };
    return predicate.predicates.find(({ column }) => column === 'id')?.value;
  });
}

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
        preconditionOpts: { ifGenerationMatch: 0 },
        metadata: {
          contentType: 'image/webp',
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });
    }
    expect(updateMany.mock.calls).toEqual([
      [
        venues,
        { mapPreviewPath: path },
        {
          where: and(eq('id', 'venue-1'), eq('latitude', 40.72), eq('longitude', -73.99)),
          touch: false,
        },
      ],
      [
        venues,
        { mapPreviewPath: path },
        {
          where: and(eq('id', 'venue-2'), eq('latitude', 40.720001), eq('longitude', -73.99)),
          touch: false,
        },
      ],
    ]);
  });

  it('records previews that are in the bucket already without drawing them', async () => {
    files = new Set([`${path}/light.webp`, `${path}/dark.webp`]);
    all.mockResolvedValue([venue]);
    await prepareMissingVenueMaps();
    expect(draw).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledOnce();
  });

  it('finishes the pair when another server saves the first preview during the draw', async () => {
    all.mockResolvedValue([venue]);
    save.mockImplementationOnce(async (name: string) => {
      files.add(name);
      throw Object.assign(new Error('Already exists'), { code: 412 });
    });
    await prepareMissingVenueMaps();
    expect(files).toEqual(new Set([`${path}/light.webp`, `${path}/dark.webp`]));
    expect(updatedIds()).toEqual([venue.id]);
  });

  it('leaves the path unset when a preview upload fails', async () => {
    all.mockResolvedValue([venue]);
    save.mockRejectedValueOnce(Object.assign(new Error('Unavailable'), { code: 503 }));
    await prepareMissingVenueMaps();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('leaves storage alone when every venue has its previews', async () => {
    all.mockResolvedValue([saved, { ...venue, latitude: null, longitude: null }]);
    await prepareMissingVenueMaps();
    expect(getBucket).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('records nothing for a venue that failed, carries on, and retries only what is missing', async () => {
    const other = { ...venue, id: 'venue-2', latitude: 40.75 };
    all.mockResolvedValue([venue, other]);
    draw.mockResolvedValueOnce(bytes).mockRejectedValueOnce(new Error('No tiles'));
    await prepareMissingVenueMaps();
    expect(updatedIds()).toEqual(['venue-2']);

    draw.mockClear();
    all.mockResolvedValue([venue]);
    await prepareMissingVenueMaps();
    expect(draw.mock.calls).toEqual([[40.72, -73.99, 'dark']]);
    expect(updatedIds()).toEqual(['venue-2', 'venue-1']);
  });

  it('draws the new place of a venue that moved, and forgets the old when it has none', async () => {
    find.mockResolvedValueOnce({ ...saved, latitude: 40.75 });
    await prepareVenueMaps('venue-1');
    const moved = 'maps/venue/v1/40.75000,-73.99000';
    expect(updateMany).toHaveBeenLastCalledWith(
      venues,
      { mapPreviewPath: moved },
      {
        where: and(eq('id', 'venue-1'), eq('latitude', 40.75), eq('longitude', -73.99)),
        touch: false,
      }
    );
    getBucket.mockClear();
    find.mockResolvedValueOnce({ ...saved, latitude: null });
    await prepareVenueMaps('venue-1');
    expect(getBucket).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenLastCalledWith(
      venues,
      { mapPreviewPath: null },
      { where: and(eq('id', 'venue-1'), isNull('latitude'), eq('longitude', -73.99)), touch: false }
    );
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('keeps the original path without overwriting when a venue moves back while its map is drawn', async () => {
    files = new Set([`${path}/light.webp`, `${path}/dark.webp`]);
    let row = { ...saved, latitude: 40.75 };
    find.mockImplementation(async () => row);
    updateMany.mockImplementation(async (_table, changes, { where }) => {
      if (matchesWhere(row, where)) {
        row = { ...row, ...changes };
      }
    });
    draw.mockImplementationOnce(async () => {
      row = { ...row, latitude: 40.72 };
      void prepareVenueMaps('venue-1');
      return bytes;
    });
    await prepareVenueMaps('venue-1');
    // The stale render never overwrote the row's path, even before the second queued run settles
    expect(mapPreviewPath(row)).toBe(path);
    await pendingVenueMaps();
    expect(mapPreviewPath(row)).toBe(path);
  });

  it('does not start a draw after shutdown during the last storage check', async () => {
    const stop = new AbortController();
    all.mockResolvedValue([venue]);
    const exists = vi
      .fn()
      .mockResolvedValueOnce([true])
      .mockImplementationOnce(async () => {
        stop.abort();
        return [false];
      });
    getBucket.mockResolvedValue({ file: () => ({ exists, save }) });
    await prepareMissingVenueMaps(stop.signal);
    expect(exists).toHaveBeenCalledTimes(2);
    expect(draw).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('does not upload a picture that was being drawn at shutdown', async () => {
    const stop = new AbortController();
    all.mockResolvedValue([venue]);
    draw.mockImplementationOnce(async () => {
      stop.abort();
      return bytes;
    });
    await prepareMissingVenueMaps(stop.signal);
    expect(draw).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('leaves the path for the next run when shutdown starts during the last upload', async () => {
    const stop = new AbortController();
    all.mockResolvedValue([venue]);
    files.add(`${path}/light.webp`);
    save.mockImplementationOnce(async () => stop.abort());
    await prepareMissingVenueMaps(stop.signal);
    expect(save).toHaveBeenCalledOnce();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('skips storage and database updates when already aborted', async () => {
    const stop = new AbortController();
    stop.abort();
    all.mockResolvedValue([venue, { ...saved, id: 'venue-2', latitude: null }]);
    await prepareMissingVenueMaps(stop.signal);
    expect(all).not.toHaveBeenCalled();
    expect(getBucket).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("doesn't publish a venue saved in development", async () => {
    vi.stubEnv('NODE_ENV', 'development');
    await prepareVenueMaps('venue-1');
    expect(getBucket).not.toHaveBeenCalled();
  });
});
