import { getTableColumns, getTableName } from 'remix/data-table';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db from '#/database/db.ts';
import { videos, videoThumbnails } from '#/database/tables.ts';
import videoResolvers from '#/resolvers/Video.ts';

import importVideos from '../youtube.ts';

vi.mock('#/database/db.ts', async () => {
  const { createSqliteDatabase } = await import('remix/data-table/sqlite');
  return { default: createSqliteDatabase({ filename: ':memory:' }) };
});

const logger = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }));
vi.mock('@highforthis/shared/logger', () => ({ createLogger: () => logger }));

const item = (videoId: string, title: string, position: number) => ({
  snippet: {
    title,
    position,
    thumbnails: {
      default: { url: `https://i.ytimg.com/vi/${videoId}/default.jpg`, width: 120, height: 90 },
    },
  },
  contentDetails: { videoId, videoPublishedAt: '2025-06-01T12:00:00Z' },
});

const privateItem = (videoId: string) => ({
  snippet: { title: 'Private video', position: 9, thumbnails: {} },
  contentDetails: { videoId },
});

const playlist = (year: string) => ({ id: `playlist-${year}`, snippet: { title: year } });
const playlists = { items: [playlist('2025')] };

const WIDE = 8192 / 4608;
const UPRIGHT = 4608 / 8192;

/** A video's player as YouTube describes it at its largest, which is wide unless it's `upright`. */
const player = (id: string, upright = false) => ({
  id,
  player: {
    embedHtml: '<iframe></iframe>',
    embedWidth: upright ? '4608' : '8192',
    embedHeight: upright ? '8192' : '4608',
  },
});

/**
 * Answers each request to the YouTube API from fixtures. The videos whose shapes are asked for
 * are all wide, unless `players` answers for them.
 */
function stubYouTube(
  answer: (
    resource: string,
    pageToken: string | null,
    list: string | null
  ) => Response | Promise<Response>,
  players: (ids: string[]) => Response | Promise<Response> = (ids) =>
    Response.json({ items: ids.map((id) => player(id)) })
) {
  const requests: URL[] = [];
  vi.stubGlobal('fetch', async (input: URL | string) => {
    const url = new URL(input);
    requests.push(url);
    const resource = url.pathname.split('/').pop() ?? '';
    if (resource === 'videos') {
      return players((url.searchParams.get('id') ?? '').split(','));
    }
    return answer(resource, url.searchParams.get('pageToken'), url.searchParams.get('playlistId'));
  });
  return requests;
}

/** The videos each request for shapes asked about. */
const askedAbout = (requests: URL[]) =>
  requests
    .filter((url) => url.pathname.endsWith('/videos'))
    .map((url) => url.searchParams.get('id'));

describe('the YouTube import', () => {
  beforeAll(async () => {
    for (const table of [videos, videoThumbnails]) {
      const columns = Object.keys(getTableColumns(table)).map((name) => `"${name}"`);
      await db.exec(`create table "${getTableName(table)}" (${columns}, primary key ("id"))`);
    }
    await db.exec('create unique index video_data_id on "Video" ("dataId")');
    await db.exec('create unique index video_slug on "Video" ("slug")');
    // A failed thumbnail write after the previous thumbnails were removed.
    await db.exec(`create trigger refuse_thumbnail before insert on "VideoThumbnail"
      when new.width = -1 begin select raise(abort, 'refused thumbnail'); end`);
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await db.exec('delete from "VideoThumbnail"');
    await db.exec('delete from "Video"');
    for (const dataId of ['kept', 'removed']) {
      await db.create(videos, {
        id: `video-${dataId}`,
        dataId,
        slug: `original-${dataId}`,
        dataType: 'youtube',
        dataPlaylistId: 'playlist-2025',
        year: 2025,
        position: 0,
        publishedISO: '2025-06-01T12:00:00Z',
        publishedAt: new Date('2025-06-01T12:00:00Z'),
        title: dataId,
        // Their shapes are saved, so the import has only new videos to ask about
        aspectRatio: WIDE,
      });
    }
    await db.create(videoThumbnails, {
      id: 'old-thumbnail',
      videoId: 'video-kept',
      width: 120,
      height: 90,
      url: 'old.jpg',
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await db.close();
  });

  it('adds new videos, updates the ones it has and removes the ones no longer listed', async () => {
    const requests = stubYouTube((resource) =>
      Response.json(
        resource === 'playlists'
          ? playlists
          : { items: [item('kept', 'Kept (Night 1)', 0), item('new', 'New (Night 2)', 1)] }
      )
    );

    await expect(importVideos()).resolves.toEqual({
      added: 1,
      removed: 1,
      complete: true,
    });

    expect(requests.map((url) => url.pathname)).toEqual([
      '/youtube/v3/playlists',
      '/youtube/v3/playlistItems',
      '/youtube/v3/videos',
    ]);
    expect(requests.map((url) => url.searchParams.get('maxResults'))).toEqual(['50', '50', null]);
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({
      title: 'Kept (Night 1)',
      slug: 'original-kept',
    });
    const added = await db.findOne(videos, { where: { dataId: 'new' } });
    expect(added).toMatchObject({
      dataPlaylistId: 'playlist-2025',
      position: 1,
      year: 2025,
      slug: 'new-night-2',
    });
    await expect(
      db.findMany(videoThumbnails, { where: { videoId: added!.id } })
    ).resolves.toMatchObject([{ width: 120, height: 90 }]);
    await expect(db.find(videoThumbnails, 'old-thumbnail')).resolves.toBeNull();
    await expect(db.find(videos, 'video-removed')).resolves.toBeNull();
  });

  it('writes nothing when YouTube lists every video as it is saved', async () => {
    const listing = { items: [item('kept', 'Kept', 0), item('removed', 'Removed', 1)] };
    stubYouTube((resource) => Response.json(resource === 'playlists' ? playlists : listing));
    await importVideos();
    const saved = await db.findMany(videoThumbnails, { orderBy: ['id', 'asc'] });
    const transaction = vi.spyOn(db, 'transaction');

    try {
      await importVideos();
    } finally {
      transaction.mockRestore();
    }

    expect(transaction).not.toHaveBeenCalled();
    await expect(db.findMany(videoThumbnails, { orderBy: ['id', 'asc'] })).resolves.toEqual(saved);
  });

  it('replaces only the thumbnails when they are all that changed', async () => {
    stubYouTube((resource) =>
      Response.json(resource === 'playlists' ? playlists : { items: [item('kept', 'kept', 0)] })
    );
    const saved = await db.find(videos, 'video-kept');

    // An update would set the video's updatedAt to this
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-01-01T00:00:00Z') });
    try {
      await importVideos();
    } finally {
      vi.useRealTimers();
    }

    await expect(db.find(videos, 'video-kept')).resolves.toEqual(saved);
    await expect(
      db.findMany(videoThumbnails, { where: { videoId: 'video-kept' } })
    ).resolves.toMatchObject([{ url: 'https://i.ytimg.com/vi/kept/default.jpg' }]);
  });

  it("saves each video's shape, asking only about the videos it has none for", async () => {
    await db.update(videos, 'video-kept', { aspectRatio: null });
    let listing = [item('kept', 'kept', 0), item('removed', 'removed', 1), item('new', 'New', 2)];
    const requests = stubYouTube(
      (resource) => Response.json(resource === 'playlists' ? playlists : { items: listing }),
      (ids) => Response.json({ items: ids.map((id) => player(id, id !== 'kept')) })
    );

    await importVideos();

    // The largest player there is, which has the video's shape
    const [asked] = requests.filter((url) => url.pathname.endsWith('/videos'));
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      part: 'player',
      id: 'kept,new',
      maxHeight: '8192',
      maxWidth: '8192',
    });
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ aspectRatio: WIDE });
    await expect(db.find(videos, 'video-removed')).resolves.toMatchObject({ aspectRatio: WIDE });
    await expect(db.findOne(videos, { where: { dataId: 'new' } })).resolves.toMatchObject({
      aspectRatio: UPRIGHT,
    });

    listing = [...listing, item('newer', 'Newer', 3)];
    await importVideos();

    expect(askedAbout(requests)).toEqual(['kept,new', 'newer']);
  });

  it('measures a replacement YouTube ID and keeps the shape for an unchanged ID', async () => {
    const updateId = (dataId: string) =>
      videoResolvers.Mutation.updateVideo({}, { id: 'video-kept', input: { dataId } });
    await expect(updateId('kept')).resolves.toMatchObject({ aspectRatio: WIDE });
    await expect(updateId('replacement')).resolves.toMatchObject({ aspectRatio: null });

    const requests = stubYouTube(
      (resource) =>
        Response.json(
          resource === 'playlists'
            ? playlists
            : {
                items: [item('replacement', 'Replacement', 0)],
              }
        ),
      (ids) => Response.json({ items: ids.map((id) => player(id, true)) })
    );
    await importVideos();

    expect(askedAbout(requests)).toEqual(['replacement']);
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({
      dataId: 'replacement',
      aspectRatio: UPRIGHT,
    });
  });

  it('asks about fifty videos at a time', async () => {
    const listing = Array.from({ length: 120 }, (_, index) =>
      item(`v${index}`, `V ${index}`, index)
    );
    const requests = stubYouTube((resource) =>
      Response.json(resource === 'playlists' ? playlists : { items: listing })
    );

    await importVideos();

    expect(askedAbout(requests).map((ids) => ids?.split(',').length)).toEqual([50, 50, 20]);
    await expect(db.count(videos, { where: { aspectRatio: WIDE } })).resolves.toBe(120);
  });

  it.each([
    ['cannot say', () => new Response(null, { status: 503 })],
    [
      "doesn't know it",
      (ids: string[]) =>
        Response.json({ items: ids.map((id) => ({ id, player: { embedHtml: '<iframe>' } })) }),
    ],
    ['leaves the video out', () => Response.json({ items: [] })],
  ])('saves a video without its shape when YouTube %s, and asks again', async (_, players) => {
    const requests = stubYouTube(
      (resource) =>
        Response.json(
          resource === 'playlists'
            ? playlists
            : {
                items: [
                  item('kept', 'kept', 0),
                  item('removed', 'removed', 1),
                  item('new', 'New', 2),
                ],
              }
        ),
      players
    );

    await importVideos();
    await expect(db.findOne(videos, { where: { dataId: 'new' } })).resolves.toMatchObject({
      title: 'New',
      aspectRatio: null,
    });

    await importVideos();
    expect(askedAbout(requests)).toEqual(['new', 'new']);
  });

  it('saves a video listed in two playlists once, as the last one lists it', async () => {
    stubYouTube((resource, _, list) =>
      Response.json(
        resource === 'playlists'
          ? { items: [playlist('2025'), playlist('2026')] }
          : {
              // Leave the other videos alone so the only transaction is the new video.
              items: [
                privateItem('kept'),
                privateItem('removed'),
                item('twice', 'Twice', list === 'playlist-2026' ? 1 : 0),
              ],
            }
      )
    );

    const transaction = vi.spyOn(db, 'transaction');
    try {
      await importVideos();
      expect(transaction).toHaveBeenCalledTimes(1);
      transaction.mockClear();
      await importVideos();
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      transaction.mockRestore();
    }

    await expect(db.findMany(videos, { where: { dataId: 'twice' } })).resolves.toMatchObject([
      { year: 2026, position: 1, slug: 'twice' },
    ]);
  });

  it.each([
    ['2025', '2026'],
    ['2026', '2025'],
  ])('keeps a moved video when reading %s then %s', async (a, b) => {
    stubYouTube((resource, _, list) =>
      Response.json(
        resource === 'playlists'
          ? { items: [playlist(a), playlist(b)] }
          : { items: list === 'playlist-2026' ? [item('kept', 'Moved', 0)] : [] }
      )
    );

    await importVideos();

    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({
      slug: 'original-kept',
      year: 2026,
      dataPlaylistId: 'playlist-2026',
    });
    await expect(db.find(videos, 'video-removed')).resolves.toBeNull();
  });

  it('defers removals when a possible destination playlist failed to load', async () => {
    stubYouTube((resource, _, list) => {
      if (resource === 'playlists')
        return Response.json({ items: [playlist('2025'), playlist('2026')] });
      return list === 'playlist-2026'
        ? new Response(null, { status: 503 })
        : Response.json({ items: [item('kept', 'Updated', 0)] });
    });

    await expect(importVideos()).resolves.toMatchObject({ removed: 0, complete: false });

    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ title: 'Updated' });
    await expect(db.find(videos, 'video-removed')).resolves.toMatchObject({
      slug: 'original-removed',
    });
  });

  it('rolls back the video and its thumbnails when replacement thumbnails cannot be saved', async () => {
    const changed = item('kept', 'Renamed', 0);
    changed.snippet.thumbnails.default.width = -1;
    stubYouTube((resource) =>
      Response.json(resource === 'playlists' ? playlists : { items: [changed] })
    );

    await expect(importVideos()).rejects.toThrow('Database execution failed');

    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ title: 'kept' });
    await expect(db.find(videoThumbnails, 'old-thumbnail')).resolves.toMatchObject({
      url: 'old.jpg',
    });
  });

  it('reads every page of a playlist', async () => {
    stubYouTube((resource, pageToken) => {
      if (resource === 'playlists') return Response.json(playlists);
      return Response.json(
        pageToken
          ? { items: [item('removed', 'Second page', 50)] }
          : { items: [item('kept', 'First page', 0)], nextPageToken: 'page-2' }
      );
    });

    await importVideos();

    await expect(db.find(videos, 'video-removed')).resolves.toMatchObject({ title: 'Second page' });
  });

  it('keeps a video that has gone private, without updating it', async () => {
    stubYouTube((resource) =>
      Response.json(
        resource === 'playlists'
          ? playlists
          : { items: [item('kept', 'Kept', 0), privateItem('removed')] }
      )
    );

    await importVideos();

    await expect(db.find(videos, 'video-removed')).resolves.toMatchObject({ title: 'removed' });
  });

  it.each([
    [
      'an error',
      () => Response.json({ error: { code: 403, message: 'quotaExceeded' } }, { status: 403 }),
    ],
    ['an error with a successful status', () => Response.json({ error: { code: 500 } })],
    ['something other than JSON', () => new Response('<html>Bad Gateway</html>', { status: 502 })],
  ])('changes nothing in a playlist that YouTube answers with %s', async (_, failure) => {
    stubYouTube((resource) => (resource === 'playlists' ? Response.json(playlists) : failure()));

    await importVideos();

    await expect(db.count(videos)).resolves.toBe(2);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ playlistId: 'playlist-2025' }),
      expect.any(String)
    );
  });

  it('changes nothing in a playlist when one of its pages fails', async () => {
    stubYouTube((resource, pageToken) => {
      if (resource === 'playlists') return Response.json(playlists);
      return pageToken
        ? new Response(null, { status: 500 })
        : Response.json({ items: [item('kept', 'First page', 0)], nextPageToken: 'page-2' });
    });

    await importVideos();

    await expect(db.count(videos)).resolves.toBe(2);
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ title: 'kept' });
  });

  it('gives up quietly when the playlists cannot be listed', async () => {
    stubYouTube(() => {
      throw new TypeError('fetch failed');
    });

    await expect(importVideos()).resolves.toEqual({ added: 0, removed: 0, complete: false });
    await expect(db.count(videos)).resolves.toBe(2);
  });

  it('stops promptly when aborted during shutdown', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetched = stubYouTube(() => Response.json(playlists));

    await expect(importVideos(controller.signal)).resolves.toEqual({
      added: 0,
      removed: 0,
      complete: false,
    });
    expect(fetched).toHaveLength(0);
  });

  it('ends a request to YouTube when the server stops, without a warning', async () => {
    const controller = new AbortController();
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal('fetch', async (_: URL, init?: RequestInit) => {
      signal = init?.signal;
      controller.abort();
      throw signal?.reason;
    });

    await expect(importVideos(controller.signal)).resolves.toEqual({
      added: 0,
      removed: 0,
      complete: false,
    });
    expect(signal?.aborted).toBeTruthy();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('asks for no more pages once the server is stopping', async () => {
    const controller = new AbortController();
    const fetched = stubYouTube((resource, pageToken) => {
      if (resource === 'playlists') return Response.json(playlists);
      if (pageToken) return Response.json({ items: [] });
      controller.abort();
      return Response.json({ items: [item('kept', 'kept', 0)], nextPageToken: 'more' });
    });

    await importVideos(controller.signal);

    expect(fetched.filter((url) => url.pathname.endsWith('/playlistItems'))).toHaveLength(1);
    await expect(db.count(videos)).resolves.toBe(2);
  });

  it('writes nothing when the server stops during a playlist request', async () => {
    const controller = new AbortController();
    const fetched = stubYouTube((resource) => {
      if (resource === 'playlists') return Response.json(playlists);
      controller.abort();
      return Response.json({ items: [item('kept', 'Renamed', 0), item('new', 'New', 1)] });
    });

    await expect(importVideos(controller.signal)).resolves.toEqual({
      added: 0,
      removed: 0,
      complete: false,
    });
    expect(askedAbout(fetched)).toEqual([]);
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ title: 'kept' });
    await expect(db.count(videos)).resolves.toBe(2);
  });

  it('saves nothing when the server stops while the shapes are asked for', async () => {
    const controller = new AbortController();
    stubYouTube(
      (resource) => {
        if (resource === 'playlists') return Response.json(playlists);
        return Response.json({ items: [item('kept', 'Renamed', 0), item('new', 'New', 1)] });
      },
      (ids) => {
        controller.abort();
        return Response.json({ items: ids.map((id) => player(id)) });
      }
    );

    await expect(importVideos(controller.signal)).resolves.toEqual({
      added: 0,
      removed: 0,
      complete: false,
    });
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ title: 'kept' });
    await expect(db.count(videos)).resolves.toBe(2);
  });

  it('removes no more videos once the server is stopping, and says it did not finish', async () => {
    const controller = new AbortController();
    // Neither saved video is listed any more
    stubYouTube((resource) => Response.json(resource === 'playlists' ? playlists : { items: [] }));
    const transaction = db.transaction.bind(db);
    const removal = vi.spyOn(db, 'transaction').mockImplementationOnce(async (work) => {
      const removed = await transaction(work);
      controller.abort();
      return removed;
    });

    try {
      await expect(importVideos(controller.signal)).resolves.toEqual({
        added: 0,
        removed: 1,
        complete: false,
      });
      await expect(db.count(videos)).resolves.toBe(1);
    } finally {
      removal.mockRestore();
    }
  });

  it('keeps edits to both listed and missing videos made during the playlist request', async () => {
    stubYouTube(async (resource) => {
      if (resource === 'playlists') return Response.json(playlists);
      await db.update(videos, 'video-kept', { title: 'Edited' });
      await db.update(videos, 'video-removed', { dataId: 'replacement' });
      return Response.json({ items: [item('kept', 'Before the edit', 0)] });
    });

    await expect(importVideos()).resolves.toEqual({ added: 0, removed: 0, complete: true });
    await expect(db.find(videos, 'video-kept')).resolves.toMatchObject({ title: 'Edited' });
    await expect(db.find(videoThumbnails, 'old-thumbnail')).resolves.toMatchObject({
      url: 'old.jpg',
    });
    await expect(db.find(videos, 'video-removed')).resolves.toMatchObject({
      dataId: 'replacement',
    });
  });

  it('leaves a newer import’s thumbnails alone even when only the thumbnails changed', async () => {
    stubYouTube(async (resource) => {
      if (resource === 'playlists') return Response.json(playlists);
      await db.update(videoThumbnails, 'old-thumbnail', { url: 'newer.jpg' });
      return Response.json({ items: [item('kept', 'kept', 0), privateItem('removed')] });
    });

    await importVideos();
    await expect(db.find(videoThumbnails, 'old-thumbnail')).resolves.toMatchObject({
      url: 'newer.jpg',
    });
  });

  it('handles a video inserted or deleted by another writer while playlists were loading', async () => {
    stubYouTube(
      (resource) => {
        if (resource === 'playlists') return Response.json(playlists);
        return Response.json({
          items: [item('kept', 'Updated', 0), item('concurrent', 'Concurrent', 1)],
        });
      },
      async (ids) => {
        // Another server inserted the new video first, and an admin deleted an existing one
        await db.create(videos, {
          id: 'video-concurrent',
          dataId: 'concurrent',
          slug: 'concurrent-from-other-server',
          dataType: 'youtube',
          dataPlaylistId: 'playlist-2025',
          year: 2025,
          publishedAt: new Date('2025-05-01T00:00:00.000Z'),
          publishedISO: '2025-05-01T00:00:00.000Z',
          title: 'Concurrent',
          position: 1,
        });
        await db.delete(videos, 'video-kept');
        return Response.json({ items: ids.map((id) => player(id)) });
      }
    );

    await expect(importVideos()).resolves.toEqual({ added: 0, removed: 1, complete: true });

    await expect(db.find(videos, 'video-concurrent')).resolves.toMatchObject({
      slug: 'concurrent-from-other-server',
      publishedISO: '2025-05-01T00:00:00.000Z',
    });
    await expect(
      db.findMany(videoThumbnails, { where: { videoId: 'video-concurrent' } })
    ).resolves.toHaveLength(1);
    await expect(db.find(videos, 'video-kept')).resolves.toBeNull();
  });
});
