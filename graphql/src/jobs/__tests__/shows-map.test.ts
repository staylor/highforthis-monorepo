import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PLACES_MAPS, SHOWS_MAP_FRAMES } from '@highforthis/shared/shows-map';

const { all, draw, getBucket } = vi.hoisted(() => ({
  all: vi.fn(),
  draw: vi.fn(),
  getBucket: vi.fn(),
}));

vi.mock('#/database/db.ts', () => {
  const query = { all } as Record<string, unknown>;
  for (const step of ['join', 'where', 'orderBy', 'select']) query[step] = () => query;
  return { default: { query: () => query } };
});
vi.mock('#/uploads/adapter.ts', () => ({ getBucket }));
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
const names = SHOWS_MAP_FRAMES.flatMap((frame) => [
  `maps/shows/${frame}/light.avif`,
  `maps/shows/${frame}/dark.avif`,
]);
const pictures = SHOWS_MAP_FRAMES.flatMap((frame) =>
  (['light', 'dark'] as const).map((theme) => ({ frame, theme, avif: new Uint8Array([1]) }))
);

describe("the maps' pictures", () => {
  /** The bucket: each file's metadata */
  let files: Map<string, { metadata: { drawing: string } }>;
  const looks = vi.fn();
  const { signal } = new AbortController();

  /** The jobs as a server that has just started has them */
  async function startedJobs() {
    vi.resetModules();
    return import('../shows-map.ts');
  }
  const started = async () => (await startedJobs()).prepareShowsMap;

  beforeEach(() => {
    vi.resetAllMocks();
    files = new Map();
    draw.mockResolvedValue(pictures);
    getBucket.mockResolvedValue({
      file: (name: string) => ({
        getMetadata: async () => {
          looks(name);
          const metadata = files.get(name);
          if (!metadata) throw Object.assign(new Error('Not Found'), { code: 404 });
          return [metadata];
        },
        save: async (_bytes: Uint8Array, { metadata }: { metadata: never }) => {
          files.set(name, metadata);
        },
      }),
    });
  });

  it('draws the venues with shows coming up, and saves every picture', async () => {
    all.mockResolvedValue([row('a', 40.72), row('b', 40.75), row('a', 40.72), row('c', null)]);
    const prepareShowsMap = await started();
    await prepareShowsMap(signal);
    expect(draw).toHaveBeenCalledExactlyOnceWith(
      {
        bounds: [-73.99, 40.72, -73.99, 40.75],
        pins: [
          { name: 'Venue a', latitude: 40.72, longitude: -73.99, shows: 2 },
          { name: 'Venue b', latitude: 40.75, longitude: -73.99, shows: 1 },
        ],
      },
      signal
    );
    expect([...files.keys()]).toEqual(names);
    expect(files.get(names[0])).toEqual({
      contentType: 'image/avif',
      cacheControl: 'no-cache',
      metadata: { drawing: expect.any(String) },
    });
  });

  it('draws again only when the map changes, and asks the bucket only once', async () => {
    all.mockResolvedValue([row('a', 40.72)]);
    const prepareShowsMap = await started();
    await prepareShowsMap(signal);
    await prepareShowsMap(signal);
    expect(draw).toHaveBeenCalledOnce();
    expect(looks).toHaveBeenCalledTimes(names.length);

    all.mockResolvedValue([row('a', 40.72), row('a', 40.72)]);
    await prepareShowsMap(signal);
    expect(draw).toHaveBeenCalledTimes(2);

    // The next server finds them there
    await (
      await started()
    )(signal);
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it('draws them again after a run that failed or saved only some', async () => {
    all.mockResolvedValue([row('a', 40.72)]);
    const prepareShowsMap = await started();
    draw.mockRejectedValueOnce(new Error('No tiles'));
    await expect(prepareShowsMap(signal)).rejects.toThrow('No tiles');
    expect(files.size).toBe(0);
    await prepareShowsMap(signal);
    expect(files.size).toBe(names.length);

    files.delete(names[3]);
    await (
      await started()
    )(signal);
    expect(files.size).toBe(names.length);
  });

  it('leaves the pictures alone when no venue is on the map', async () => {
    all.mockResolvedValue([row('a', null)]);
    await (
      await started()
    )(signal);
    expect(getBucket).not.toHaveBeenCalled();
  });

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
    expect([...files.keys()]).toEqual(
      PLACES_MAPS.flatMap((map) => names.map((name) => name.replace('shows', `places/${map}`)))
    );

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
    expect([...files.keys()]).toEqual(
      (['eats', 'drinks'] as const).flatMap((map) =>
        names.map((name) => name.replace('shows', `places/${map}`))
      )
    );

    await preparePlacesMaps(signal);
    expect(draw).toHaveBeenCalledTimes(4);
    expect([...files.keys()].toSorted()).toEqual(
      PLACES_MAPS.flatMap((map) =>
        names.map((name) => name.replace('shows', `places/${map}`))
      ).toSorted()
    );
  });
});
