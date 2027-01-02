import { and, eq, inList } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Found } from '#/database/full-text.ts';
import {
  artists,
  establishmentCuisine,
  establishmentNeighborhood,
  establishments,
  mediaUploads,
  podcasts,
  postArtists,
  postFeaturedMedia,
  posts,
  shows,
  venues,
} from '#/database/tables.ts';

import podcastResolvers from '../Podcast.ts';
import postResolvers from '../Post.ts';
import resolvers from '../Search.ts';

const db = vi.hoisted(() => ({ exec: vi.fn(), findMany: vi.fn() }));

vi.mock('#/database/db.ts', () => ({ default: db }));

const { SearchResults } = resolvers;

const results = (ids: Partial<Found['ids']>): Found => ({
  fuzzy: false,
  ids: {
    artist: [],
    venue: [],
    establishment: [],
    show: [],
    video: [],
    post: [],
    podcast: [],
    ...ids,
  },
});

describe('SearchResults', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('loads a page of what was found, in the order the search had it', async () => {
    // The database answers in whatever order it likes
    db.findMany.mockResolvedValue([{ id: 'a3' }, { id: 'a2' }]);
    const search = results({ artist: ['a1', 'a2', 'a3', 'a4'] });
    const after = Buffer.from('arrayconnection:0').toString('base64');

    const page = await SearchResults.artists(search, { first: 2, after });

    expect(db.findMany).toHaveBeenCalledWith(artists, {
      where: and(inList('id', ['a2', 'a3']), eq('excludeFromSearch', false)),
    });
    expect(page.edges.map(({ node }) => node.id)).toEqual(['a2', 'a3']);
    expect(page).toMatchObject({ count: 4, pageInfo: { hasNextPage: true } });
  });

  // The page asks for none of a kind it isn't showing, for how many there are
  it('counts what was found without loading any of it', async () => {
    const page = await SearchResults.artists(results({ artist: ['a1', 'a2'] }), { first: 0 });

    expect(page).toMatchObject({ count: 2, edges: [] });
    expect(db.findMany).not.toHaveBeenCalled();
  });

  it('fills a gap left by a deleted record and adjusts the count and cursor', async () => {
    db.findMany
      .mockResolvedValueOnce([{ id: 'a2' }])
      .mockResolvedValueOnce([{ id: 'a3' }, { id: 'a2' }]);

    const search = results({ artist: ['a1', 'a2', 'a3'] });
    const page = await SearchResults.artists(search, { first: 2 });

    expect(page.edges.map(({ node }) => node.id)).toEqual(['a2', 'a3']);
    expect(page.count).toBe(2);
    expect(page.pageInfo.hasNextPage).toBe(false);
    expect(page.pageInfo.endCursor).toBe(Buffer.from('arrayconnection:1').toString('base64'));
  });

  it('checks visibility again when loading posts and venues by ID', async () => {
    db.findMany.mockResolvedValue([]);
    const search = results({ post: ['p'], venue: ['v'] });
    await expect(SearchResults.posts(search, {})).resolves.toMatchObject({ count: 0, edges: [] });
    await expect(SearchResults.venues(search, {})).resolves.toMatchObject({ count: 0, edges: [] });
    expect(db.findMany).toHaveBeenCalledWith(posts, {
      where: and(inList('id', ['p']), eq('status', 'PUBLISH')),
    });
    expect(db.findMany).toHaveBeenCalledWith(venues, {
      where: and(inList('id', ['v']), eq('excludeFromSearch', false)),
    });
  });

  it('loads places with the cuisine and neighborhood their rows say', async () => {
    db.findMany.mockResolvedValue([{ id: 'e1' }]);
    const page = await SearchResults.establishments(results({ establishment: ['e1'] }), {});
    expect(page.edges.map(({ node }) => node.id)).toEqual(['e1']);
    expect(db.findMany).toHaveBeenCalledExactlyOnceWith(establishments, {
      where: inList('id', ['e1']),
      with: { cuisine: establishmentCuisine, neighborhood: establishmentNeighborhood },
    });
  });

  it('loads only the requested post relations, together for the page', async () => {
    db.findMany
      .mockResolvedValueOnce([{ id: 'p1' }, { id: 'p2' }])
      .mockResolvedValueOnce([{ postId: 'p2', artist: { id: 'a' } }])
      .mockResolvedValueOnce([{ postId: 'p1', media: { id: 'm' } }]);
    const { edges } = await SearchResults.posts(results({ post: ['p1', 'p2'] }), {});
    expect(db.findMany).toHaveBeenCalledTimes(1);
    const { artists, featuredMedia } = postResolvers.Post;
    await expect(Promise.all(edges.map(({ node }) => artists(node)))).resolves.toEqual([
      [],
      [{ id: 'a' }],
    ]);
    await expect(Promise.all(edges.map(({ node }) => featuredMedia(node)))).resolves.toEqual([
      [{ id: 'm' }],
      [],
    ]);
    expect(db.findMany.mock.calls.map(([table]) => table)).toEqual([
      posts,
      postArtists,
      postFeaturedMedia,
    ]);
  });

  it('loads podcast media only when asked, in one query for the page', async () => {
    db.findMany
      .mockResolvedValueOnce([
        { id: 'p1', audioId: 'm1' },
        { id: 'p2', audioId: 'm2' },
      ])
      .mockResolvedValueOnce([{ id: 'm2' }, { id: 'm1' }]);
    const { edges } = await SearchResults.podcasts(results({ podcast: ['p1', 'p2'] }), {});
    expect(db.findMany).toHaveBeenCalledExactlyOnceWith(podcasts, {
      where: inList('id', ['p1', 'p2']),
    });
    await expect(
      Promise.all(edges.map(({ node }) => podcastResolvers.Podcast.audio(node)))
    ).resolves.toEqual([{ id: 'm1' }, { id: 'm2' }]);
    expect(db.findMany).toHaveBeenCalledTimes(2);
    expect(db.findMany).toHaveBeenLastCalledWith(mediaUploads, {
      where: inList('id', ['m1', 'm2']),
    });
  });

  it('gives shows the filter their years are listed by, or none when no show was found', async () => {
    db.findMany.mockImplementation(async (table) =>
      table === shows ? [{ id: 's1', venueId: 'v1' }] : []
    );
    db.exec.mockResolvedValue({ rows: [] });

    const { filter } = await SearchResults.shows(results({ show: ['s1'] }), {});
    expect(filter).toEqual(inList('id', ['s1']));

    const empty = await SearchResults.shows(results({}), {});
    expect(empty).toMatchObject({ count: 0, filter: null });
  });
});
