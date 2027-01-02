import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { videos } from '#/database/tables.ts';

import { posterPath, prepareVideoPosters } from '../video-posters.ts';

const { all, find, save, updateMany } = vi.hoisted(() => ({
  all: vi.fn(),
  find: vi.fn(),
  save: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({
  default: {
    query: () => ({ with: () => ({ all }) }),
    transaction: (work: (tx: unknown) => unknown) => work({ find, updateMany }),
  },
}));
vi.mock('#/uploads/adapter.ts', async (original) => ({
  ...(await original<typeof import('#/uploads/adapter.ts')>()),
  getBucket: async () => ({
    file: (name: string) => ({ save: (...args: unknown[]) => save(name, ...args) }),
  }),
}));

const UPRIGHT = 9 / 16;
const thumbnail = (name: string, width: number) => ({
  url: `https://i.ytimg.com/vi/nfwphs2wlBQ/${name}.jpg`,
  width,
});
const video = {
  id: 'video-1',
  dataId: 'nfwphs2wlBQ',
  aspectRatio: 16 / 9,
  posterPath: null as string | null,
  thumbnails: [
    thumbnail('mqdefault', 320),
    thumbnail('maxresdefault', 1280),
    thumbnail('sddefault', 640),
  ],
};
const wide = 'posters/v1/nfwphs2wlBQ/wide-1.78/maxresdefault-';

/** A frame as YouTube makes one: a white video in the middle, and black around it */
async function frame(width: number, height: number, ratio: number) {
  const middle = {
    width: Math.min(width, Math.round(height * ratio)),
    height: Math.min(height, Math.round(width / ratio)),
    channels: 3 as const,
    background: '#fff',
  };
  return sharp({ create: { width, height, channels: 3, background: '#000' } })
    .composite([{ input: await sharp({ create: middle }).png().toBuffer() }])
    .png()
    .toBuffer();
}

describe('posterPath', () => {
  it("is the saved folder while it's of the video's ID and shape", () => {
    const saved = { ...video, posterPath: `${wide}0` };
    expect(posterPath(saved)).toBe(`${wide}0`);
    expect(posterPath({ ...saved, aspectRatio: null })).toBe(`${wide}0`);
    expect(posterPath(video)).toBeNull();
    expect(posterPath({ ...saved, dataId: 'another-one' })).toBeNull();
    expect(posterPath({ ...saved, aspectRatio: UPRIGHT })).toBeNull();
  });
});

describe('preparing video posters', () => {
  const { signal } = new AbortController();
  const fetched = vi.fn<typeof fetch>();
  const answer = async (bytes: Buffer, etag = '"1797531467"') => {
    fetched.mockResolvedValueOnce(new Response(new Uint8Array(bytes), { headers: { etag } }));
  };
  // The widths of a poster are saved together, in no set order
  const saved = async () => {
    const files = save.mock.calls.toSorted(([a], [b]) =>
      a.localeCompare(b, 'en', { numeric: true })
    );
    return Promise.all(
      files.map(async ([name, bytes]) => {
        const { width, height } = await sharp(bytes).metadata();
        const { channels } = await sharp(bytes).stats();
        return { name, size: [width, height], clean: channels.every(({ mean }) => mean > 250) };
      })
    );
  };

  beforeEach(() => {
    vi.resetAllMocks();
    find.mockImplementation(async (_, id) =>
      (await all()).find((row: typeof video) => row.id === id)
    );
    updateMany.mockResolvedValue({ affectedRows: 1 });
    vi.stubGlobal('fetch', fetched);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves every width of the widest picture, and then records where they're saved", async () => {
    all.mockResolvedValue([video]);
    await answer(await frame(1280, 720, 16 / 9));
    await prepareVideoPosters(signal);
    expect(fetched.mock.calls.map(([url]) => url)).toEqual([thumbnail('maxresdefault', 1280).url]);
    const path = `${wide}1797531467`;
    await expect(saved()).resolves.toEqual([
      { name: `${path}/320.webp`, size: [320, 180], clean: true },
      { name: `${path}/480.webp`, size: [480, 270], clean: true },
      { name: `${path}/640.webp`, size: [640, 360], clean: true },
      { name: `${path}/1280.webp`, size: [1280, 720], clean: true },
    ]);
    expect(updateMany.mock.calls).toEqual([
      [videos, { posterPath: path }, { where: { id: 'video-1' }, touch: false }],
    ]);
    expect(save.mock.invocationCallOrder.at(-1)).toBeLessThan(
      updateMany.mock.invocationCallOrder[0]
    );
  });

  it("cuts off a 4:3 picture's black bars, and never enlarges it", async () => {
    all.mockResolvedValue([{ ...video, thumbnails: [thumbnail('sddefault', 640)] }]);
    await answer(await frame(640, 480, 16 / 9), '"0"');
    await prepareVideoPosters(signal);
    const posters = await saved();
    expect(posters.map(({ size }) => size)).toEqual([
      [320, 180],
      [480, 270],
      [640, 360],
      [640, 360],
    ]);
    expect(posters.every(({ clean }) => clean)).toBeTruthy();
    expect(updateMany.mock.calls[0][1]).toEqual({
      posterPath: 'posters/v1/nfwphs2wlBQ/wide-1.78/sddefault-0',
    });
  });

  it('keeps all of a video in another shape, and only that', async () => {
    const square = { ...video, aspectRatio: 1 };
    const old = { ...video, aspectRatio: 4 / 3, thumbnails: [thumbnail('sddefault', 640)] };
    all.mockResolvedValue([square]);
    await answer(await frame(1280, 720, 1));
    await prepareVideoPosters(signal);
    all.mockResolvedValue([old]);
    await answer(await frame(640, 480, 4 / 3));
    await prepareVideoPosters(signal);
    const posters = await saved();
    expect(posters.every(({ clean }) => clean)).toBeTruthy();
    expect(posters.map(({ name, size }) => [name.split('/')[3], size])).toEqual([
      ['wide-1.00', [320, 320]],
      ['wide-1.00', [480, 480]],
      ['wide-1.00', [640, 640]],
      ['wide-1.00', [720, 720]],
      ['wide-1.33', [320, 240]],
      ['wide-1.33', [480, 360]],
      ['wide-1.33', [640, 480]],
      ['wide-1.33', [640, 480]],
    ]);
  });

  it("has only the middle of an upright video's picture, whatever its size", async () => {
    for (const [name, width, height, sizes] of [
      [
        'maxresdefault',
        1280,
        720,
        [
          [260, 468],
          [320, 576],
          [400, 720],
        ],
      ],
      [
        'sddefault',
        640,
        480,
        [
          [260, 467],
          [267, 480],
          [267, 480],
        ],
      ],
      [
        'mqdefault',
        320,
        180,
        [
          [100, 180],
          [100, 180],
          [100, 180],
        ],
      ],
    ] as const) {
      save.mockClear();
      all.mockResolvedValue([
        { ...video, aspectRatio: UPRIGHT, thumbnails: [thumbnail(name, width)] },
      ]);
      await answer(await frame(width, height, UPRIGHT));
      await prepareVideoPosters(signal);
      const posters = await saved();
      expect(posters.map(({ size }) => size)).toEqual(sizes);
      expect(posters.every(({ clean }) => clean)).toBeTruthy();
      expect(posters[0].name).toBe(`posters/v1/nfwphs2wlBQ/upright/${name}-1797531467/260.webp`);
    }
  });

  it('asks YouTube only whether a saved picture has changed', async () => {
    all.mockResolvedValue([{ ...video, posterPath: `${wide}0` }]);
    fetched.mockResolvedValueOnce(new Response(null, { status: 304 }));
    await prepareVideoPosters(signal);
    expect(fetched.mock.calls[0][1]?.headers).toEqual({ 'If-None-Match': '"0"' });
    expect(save).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();

    await answer(await frame(1280, 720, 16 / 9));
    await prepareVideoPosters(signal);
    expect(save).toHaveBeenCalledTimes(4);
    expect(updateMany.mock.calls[0][1]).toEqual({ posterPath: `${wide}1797531467` });
  });

  it('makes new posters of a video that has changed its shape or has a wider picture', async () => {
    all.mockResolvedValue([
      { ...video, aspectRatio: UPRIGHT, posterPath: `${wide}0` },
      { ...video, id: 'video-2', posterPath: 'posters/v1/nfwphs2wlBQ/wide-1.78/sddefault-0' },
    ]);
    const picture = await frame(1280, 720, UPRIGHT);
    await answer(picture, '"0"');
    await answer(picture, '"0"');
    await prepareVideoPosters(signal);
    expect(fetched.mock.calls.map(([, init]) => init?.headers)).toEqual([{}, {}]);
    expect(updateMany.mock.calls.map(([, changes]) => changes.posterPath)).toEqual([
      'posters/v1/nfwphs2wlBQ/upright/maxresdefault-0',
      `${wide}0`,
    ]);
  });

  it('skips thumbnails left over from a previous YouTube ID', async () => {
    all.mockResolvedValue([{ ...video, dataId: 'replacement' }]);
    await prepareVideoPosters(signal);
    expect(fetched).not.toHaveBeenCalled();
  });

  it.each([
    ['deleted', null],
    ['replaced', { ...video, dataId: 'replacement' }],
    ['measured', { ...video, aspectRatio: UPRIGHT }],
    ['given another picture', { ...video, thumbnails: [thumbnail('sddefault', 640)] }],
    ['given newer posters', { ...video, posterPath: `${wide}newer` }],
  ])('discards a poster when the video was %s while it was uploading', async (_, current) => {
    all.mockResolvedValue([video]);
    find.mockResolvedValueOnce(current);
    await answer(await frame(320, 180, 16 / 9));
    await prepareVideoPosters(signal);
    expect(save).toHaveBeenCalledTimes(4);
    expect(find.mock.invocationCallOrder[0]).toBeGreaterThan(save.mock.invocationCallOrder.at(-1)!);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('records nothing for a video that failed, and carries on', async () => {
    all.mockResolvedValue([
      video,
      { ...video, id: 'video-2' },
      { ...video, id: 'video-3', thumbnails: [] },
      { ...video, id: 'video-4' },
    ]);
    const picture = await frame(1280, 720, 16 / 9);
    fetched.mockResolvedValueOnce(new Response('missing', { status: 404 }));
    await answer(picture);
    save.mockRejectedValueOnce(Object.assign(new Error('Unavailable'), { code: 503 }));
    await answer(picture);
    // Another server has just saved this one
    save.mockImplementation(async () => {
      throw Object.assign(new Error('Already exists'), { code: 412 });
    });
    await prepareVideoPosters(signal);
    expect(updateMany.mock.calls.map(([, , { where }]) => where.id)).toEqual(['video-4']);
  });

  it('stops between videos when the server does', async () => {
    const stop = new AbortController();
    all.mockResolvedValue([video, { ...video, id: 'video-2' }]);
    await answer(await frame(1280, 720, 16 / 9));
    // The first video's poster is recorded as the server stops, so the second is never asked for
    updateMany.mockImplementationOnce(async () => {
      stop.abort();
      return { affectedRows: 1 };
    });
    await prepareVideoPosters(stop.signal);
    expect(updateMany).toHaveBeenCalledOnce();
    expect(fetched).toHaveBeenCalledOnce();
  });
});
