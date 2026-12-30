import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { mapDrawing, mapPreviewFolder } from '@highforthis/shared/areas';
import { PLACES_MAPS, SHOWS_MAP_FRAMES } from '@highforthis/shared/shows-map';

const { all, deleteMany, draw, find, findMany, getBucket, publishesPictures, savePicture, upsert } =
  vi.hoisted(() => ({
    all: vi.fn(),
    deleteMany: vi.fn(),
    draw: vi.fn(),
    find: vi.fn(),
    findMany: vi.fn(),
    getBucket: vi.fn(),
    publishesPictures: vi.fn(),
    savePicture: vi.fn(),
    upsert: vi.fn(),
  }));

vi.mock('#/database/db.ts', () => {
  const query = { all, upsert } as Record<string, unknown>;
  for (const step of ['join', 'where', 'orderBy', 'select']) query[step] = () => query;
  const tx = { deleteMany, find, findMany, query: () => query, exec: vi.fn() };
  return { default: { ...tx, transaction: (work: (db: typeof tx) => unknown) => work(tx) } };
});
// Kept while the modules are reset, so a test can turn a setting on
const env = vi.hoisted(() => ({ GCS_DELETE_REMOVED_MEDIA: false }));
vi.mock('#/env.ts', () => ({ default: env }));
vi.mock('#/uploads/adapter.ts', () => ({ getBucket, publishesPictures, savePicture }));
vi.mock('@highforthis/shared/shows-map-drawing', async (original) => ({
  ...(await original<typeof import('@highforthis/shared/shows-map-drawing')>()),
  drawShowsMaps: draw,
}));

const row = (venueId: string, latitude: number | null) => ({
  venueId,
  name: `Venue ${venueId}`,
  city: 'New York',
  latitude,
  longitude: latitude && -73.99,
});
const frameFiles = (prefix: string) =>
  SHOWS_MAP_FRAMES.flatMap((frame) => [
    `${prefix}/${frame}/light.avif`,
    `${prefix}/${frame}/dark.avif`,
  ]);
const pictures = SHOWS_MAP_FRAMES.flatMap((frame) =>
  (['light', 'dark'] as const).map((theme) => ({ frame, theme, avif: new Uint8Array([1]) }))
);

interface MapPreviewRow {
  id: string;
  drawing: string;
  path: string;
  updatedAt: Date;
}

describe("the maps' pictures", () => {
  let files: Set<string>;
  let rows: Map<string, MapPreviewRow>;
  const looks = vi.fn();
  const deleted = vi.fn();
  const listed = vi.fn();
  const { signal } = new AbortController();

  /** The jobs as a server that has just started has them */
  async function startedJobs() {
    vi.resetModules();
    return import('../shows-map.ts');
  }
  const started = async () => (await startedJobs()).prepareShowsMap;

  beforeEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
    files = new Set();
    rows = new Map();
    publishesPictures.mockReturnValue(true);
    draw.mockResolvedValue(pictures);
    find.mockImplementation(async (_table: unknown, id: string) => rows.get(id) ?? null);
    findMany.mockImplementation(async () => [...rows.values()]);
    upsert.mockImplementation(async (record: MapPreviewRow) => {
      rows.set(record.id, record);
      return { affectedRows: 1 };
    });
    deleteMany.mockImplementation(async (_table: unknown, { where }: { where: { id: string } }) => {
      const had = rows.delete(where.id);
      return { affectedRows: had ? 1 : 0 };
    });
    savePicture.mockImplementation(async (file: { name: string }) => {
      files.add(file.name);
    });
    getBucket.mockResolvedValue({
      file: (name: string) => ({
        name,
        exists: async () => {
          looks(name);
          return [files.has(name)];
        },
        delete: async () => {
          deleted(name);
          files.delete(name);
        },
      }),
      getFiles: async ({ prefix }: { prefix: string }) => {
        listed(prefix);
        return [
          [...files]
            .filter((name) => name.startsWith(prefix))
            .map((name) => ({
              name,
              delete: async () => {
                deleted(name);
                files.delete(name);
              },
            })),
        ];
      },
    });
  });

  afterEach(() => {
    env.GCS_DELETE_REMOVED_MEDIA = false;
  });

  it('draws the venues with shows coming up, saves every picture immutably, and records the preview', async () => {
    all.mockResolvedValue([row('a', 40.72), row('b', 40.75), row('a', 40.72), row('c', null)]);
    const prepareShowsMap = await started();
    await prepareShowsMap(signal);

    const snapshot = {
      bounds: [-73.99, 40.72, -73.99, 40.75] as const,
      pins: [
        { name: 'Venue a', latitude: 40.72, longitude: -73.99, shows: 2 },
        { name: 'Venue b', latitude: 40.75, longitude: -73.99, shows: 1 },
      ],
    };
    const drawing = mapDrawing(snapshot);
    const path = mapPreviewFolder('shows', drawing);

    expect(draw).toHaveBeenCalledExactlyOnceWith(snapshot, signal);
    expect([...files]).toEqual(frameFiles(path));
    expect(savePicture).toHaveBeenCalledWith(
      expect.objectContaining({ name: `${path}/small/light.avif` }),
      Buffer.from([1]),
      'image/avif'
    );
    expect(rows.get('shows')).toMatchObject({ id: 'shows', drawing, path });
  });

  it('draws again only when the map changes, and skips repeat checks during a burst of edits', async () => {
    all.mockResolvedValue([row('a', 40.72)]);
    const prepareShowsMap = await started();
    await prepareShowsMap(signal);
    await prepareShowsMap(signal);
    expect(draw).toHaveBeenCalledOnce();
    expect(looks).toHaveBeenCalledTimes(SHOWS_MAP_FRAMES.length * 2);

    all.mockResolvedValue([row('a', 40.72), row('a', 40.72)]);
    await prepareShowsMap(signal);
    expect(draw).toHaveBeenCalledTimes(2);

    // The next server finds the immutable files and DB row already there
    await (
      await started()
    )(signal);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('draws again after a run that failed or saved only some, and recovers a missing DB row without redrawing', async () => {
    all.mockResolvedValue([row('a', 40.72)]);
    const prepareShowsMap = await started();
    draw.mockRejectedValueOnce(new Error('No tiles'));
    await expect(prepareShowsMap(signal)).rejects.toThrow('No tiles');
    expect(files.size).toBe(0);
    expect(rows.size).toBe(0);

    await prepareShowsMap(signal);
    expect(files.size).toBe(SHOWS_MAP_FRAMES.length * 2);
    expect(rows.has('shows')).toBeTruthy();

    // A missing DB row when every file is already saved only restores the DB row
    rows.clear();
    await (
      await started()
    )(signal);
    expect(draw).toHaveBeenCalledTimes(2);
    expect(rows.has('shows')).toBeTruthy();

    // A missing file causes a redraw on the next server
    const [removed] = files;
    files.delete(removed);
    await (
      await started()
    )(signal);
    expect(draw).toHaveBeenCalledTimes(3);
    expect(files.size).toBe(SHOWS_MAP_FRAMES.length * 2);
  });

  it('repairs missing pictures on a later tick without a restart or another edit', async () => {
    vi.useFakeTimers();
    all.mockResolvedValue([row('a', 40.72)]);
    const prepare = await started();
    await prepare(signal);
    const [missing] = files;
    files.delete(missing);
    vi.advanceTimersByTime(5 * 60_000);
    await prepare(signal);
    expect(files.has(missing)).toBeTruthy();
    expect(draw).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledOnce();
  });

  it('discards a late drawing after another server has published a newer one', async () => {
    const [oldServer, newServer] = [await started(), await started()];
    const drawing = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<typeof pictures>();
    draw.mockImplementationOnce(() => {
      drawing.resolve();
      return finish.promise;
    });
    all.mockResolvedValue([row('a', 40.72)]);
    const late = oldServer(signal);
    await drawing.promise;

    all.mockResolvedValue([row('a', 40.72), row('b', 40.75)]);
    await newServer(signal);
    const current = rows.get('shows')!.drawing;
    finish.resolve(pictures);
    await late;
    expect(rows.get('shows')!.drawing).toBe(current);
    expect([...files]).toEqual(frameFiles(rows.get('shows')!.path));
    expect(draw).toHaveBeenCalledTimes(2);
  });

  // A database loaded from a production snapshot can share the bucket with the live site
  it("leaves other pictures in the bucket unless it's this server's to delete from", async () => {
    vi.useFakeTimers();
    files.add('maps/shows/live/desktop/light.avif');
    all.mockResolvedValue([row('a', 40.72)]);
    const { prepareShowsMap, PRUNE_AFTER_MS } = await startedJobs();
    await prepareShowsMap(signal);
    vi.advanceTimersByTime(PRUNE_AFTER_MS);
    await prepareShowsMap(signal);
    expect(listed).not.toHaveBeenCalled();
    expect(files.has('maps/shows/live/desktop/light.avif')).toBeTruthy();
  });

  it('prunes superseded and legacy bucket files only after the grace period', async () => {
    env.GCS_DELETE_REMOVED_MEDIA = true;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));
    // A legacy unversioned file from before hash-addressed folders
    files.add('maps/shows/desktop/light.avif');

    all.mockResolvedValue([row('a', 40.72)]);
    const { prepareShowsMap, PRUNE_AFTER_MS } = await startedJobs();
    await prepareShowsMap(signal);
    const firstPath = rows.get('shows')!.path;

    // A second drawing supersedes the first, but keeps both during the grace window
    all.mockResolvedValue([row('a', 40.72), row('b', 40.75)]);
    await prepareShowsMap(signal);
    const secondPath = rows.get('shows')!.path;
    expect(listed).not.toHaveBeenCalled();
    expect(files.has(`${firstPath}/desktop/light.avif`)).toBeTruthy();
    expect(files.has('maps/shows/desktop/light.avif')).toBeTruthy();

    // Still within the grace window
    vi.advanceTimersByTime(PRUNE_AFTER_MS - 1_000);
    await prepareShowsMap(signal);
    expect(listed).not.toHaveBeenCalled();

    // Once the grace period passes, old and legacy files are deleted and steady ticks don't re-list
    vi.advanceTimersByTime(1_000);
    await prepareShowsMap(signal);
    expect(listed).toHaveBeenCalledExactlyOnceWith('maps/shows/');
    expect([...files]).toEqual(frameFiles(secondPath));

    await prepareShowsMap(signal);
    expect(listed).toHaveBeenCalledTimes(1);
  });

  it('clears the preview row and skips the bucket when no venue is on the map', async () => {
    rows.set('shows', {
      id: 'shows',
      drawing: 'old',
      path: 'maps/shows/old',
      updatedAt: new Date(),
    });
    all.mockResolvedValue([row('a', null)]);
    const prepareShowsMap = await started();
    await prepareShowsMap(signal);
    expect(getBucket).not.toHaveBeenCalled();
    expect(rows.has('shows')).toBe(false);

    // Later runs with nothing on the map don't write to the database
    await prepareShowsMap(signal);
    expect(deleteMany).toHaveBeenCalledTimes(1);
  });

  it('prunes an empty map after the grace period, even across a restart', async () => {
    env.GCS_DELETE_REMOVED_MEDIA = true;
    vi.useFakeTimers();
    const { prepareShowsMap, PRUNE_AFTER_MS } = await startedJobs();
    all.mockResolvedValue([row('a', 40.72)]);
    await prepareShowsMap(signal);
    vi.advanceTimersByTime(PRUNE_AFTER_MS);
    all.mockResolvedValue([]);
    await prepareShowsMap(signal);
    expect(rows.get('shows')?.path).toBe('');
    vi.advanceTimersByTime(PRUNE_AFTER_MS - 1);
    const nextServer = await started();
    await nextServer(signal);
    expect(listed).not.toHaveBeenCalled();
    expect(files.size).toBe(pictures.length);

    vi.advanceTimersByTime(1);
    await nextServer(signal);
    expect(files.size).toBe(0);
    await nextServer(signal);
    expect(listed).toHaveBeenCalledOnce();
  });

  it.each([false, true])(
    'protects a preview published during pruning (empty map: %s)',
    async (empty) => {
      env.GCS_DELETE_REMOVED_MEDIA = true;
      vi.useFakeTimers();
      const { prepareShowsMap, PRUNE_AFTER_MS } = await startedJobs();
      const publish = await started();
      all.mockResolvedValue([row('a', 40.72)]);
      await prepareShowsMap(signal);
      if (empty) {
        all.mockResolvedValue([]);
        await prepareShowsMap(signal);
      }
      vi.advanceTimersByTime(PRUNE_AFTER_MS);
      const bucket = await getBucket();
      const list = bucket.getFiles;
      bucket.getFiles = async (options: { prefix: string }) => {
        all.mockResolvedValue([row('b', 40.75)]);
        await publish(signal);
        return list(options);
      };
      await prepareShowsMap(signal);
      const current = frameFiles(rows.get('shows')!.path);
      expect(deleted).not.toHaveBeenCalled();
      expect([...files]).toEqual(expect.arrayContaining(current));
      await publish(signal);
      expect([...files]).toEqual(expect.arrayContaining(current));
    }
  );

  it("draws the places' maps: all of them, the restaurants and the bars, each in its own folder", async () => {
    const place = (type: string, title: string, latitude: number | null) => ({
      type,
      title,
      city: 'Brooklyn',
      latitude,
      longitude: latitude && -73.99,
    });
    const bar = place('BAR', 'Sunny’s', 40.67);
    all.mockResolvedValue([place('RESTAURANT', 'Lucali', 40.68), bar, place('BAR', 'Lost', null)]);
    const { preparePlacesMaps } = await startedJobs();
    await preparePlacesMaps(signal);
    const lucali = { name: 'Lucali', latitude: 40.68, longitude: -73.99, shows: 1 };
    const sunnys = { name: 'Sunny’s', latitude: 40.67, longitude: -73.99, shows: 1 };
    expect(draw.mock.calls.map(([snapshot]) => snapshot)).toEqual([
      { bounds: [-73.99, 40.67, -73.99, 40.68], pins: [lucali, sunnys], plain: true },
      { bounds: [-73.99, 40.68, -73.99, 40.68], pins: [lucali], plain: true },
      { bounds: [-73.99, 40.67, -73.99, 40.67], pins: [sunnys], plain: true },
    ]);
    for (const map of PLACES_MAPS) {
      const record = rows.get(`places/${map}`);
      expect(record?.path).toBe(`maps/places/${map}/${record?.drawing}`);
      for (const file of frameFiles(record!.path)) {
        expect(files.has(file)).toBeTruthy();
      }
    }

    // Another restaurant changes two of the three
    all.mockResolvedValue([place('RESTAURANT', 'Lucali', 40.69), bar]);
    await preparePlacesMaps(signal);
    expect(draw).toHaveBeenCalledTimes(5);
  });

  it("keeps drawing the other places' maps when one fails, and retries the failed one next time", async () => {
    const place = (type: string, title: string, latitude: number) => ({
      type,
      title,
      city: 'Brooklyn',
      latitude,
      longitude: -73.99,
    });
    all.mockResolvedValue([place('RESTAURANT', 'Lucali', 40.68), place('BAR', 'Sunny’s', 40.67)]);
    const { preparePlacesMaps } = await startedJobs();
    draw.mockRejectedValueOnce(new Error('No tiles'));
    await preparePlacesMaps(signal);
    expect([...rows.keys()].toSorted()).toEqual(['places/drinks', 'places/eats']);

    await preparePlacesMaps(signal);
    expect(draw).toHaveBeenCalledTimes(4);
    expect([...rows.keys()].toSorted()).toEqual(['places/all', 'places/drinks', 'places/eats']);
  });

  it('serializes and coalesces mutation-triggered refreshes, and skips them when not publishing', async () => {
    publishesPictures.mockReturnValue(false);
    all.mockResolvedValue([row('a', 40.72)]);
    const mod = await startedJobs();
    mod.refreshShowsMap();
    await mod.pendingMaps();
    expect(draw).not.toHaveBeenCalled();

    publishesPictures.mockReturnValue(true);
    const firstStarted = Promise.withResolvers<void>();
    const finishFirst = Promise.withResolvers<typeof pictures>();
    draw.mockImplementationOnce(() => {
      firstStarted.resolve();
      return finishFirst.promise;
    });

    mod.refreshShowsMap();
    await firstStarted.promise;

    // Two edits arrive while the first draw is in flight: they coalesce into one follow-up pass
    all.mockResolvedValue([row('a', 40.72), row('b', 40.75)]);
    mod.refreshShowsMap();
    mod.refreshShowsMap();
    expect(draw).toHaveBeenCalledTimes(1);

    finishFirst.resolve(pictures);
    await mod.pendingMaps();
    expect(draw).toHaveBeenCalledTimes(2);
  });
});
