import { inList } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Found } from '#/database/full-text.ts';
import { artists, shows } from '#/database/tables.ts';

import resolvers from '../Search.ts';

const db = vi.hoisted(() => ({ exec: vi.fn(), findMany: vi.fn() }));

vi.mock('#/database/db.ts', () => ({ default: db }));

const { SearchResults } = resolvers;

const results = (ids: Partial<Found['ids']>): Found => ({
  fuzzy: false,
  ids: { artist: [], venue: [], show: [], video: [], post: [], podcast: [], ...ids },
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

    expect(db.findMany).toHaveBeenCalledWith(artists, { where: inList('id', ['a2', 'a3']) });
    expect(page.edges.map(({ node }) => node.id)).toEqual(['a2', 'a3']);
    expect(page).toMatchObject({ count: 4, pageInfo: { hasNextPage: true } });
  });

  // The page asks for none of a kind it isn't showing, for how many there are
  it('counts what was found without loading any of it', async () => {
    const page = await SearchResults.artists(results({ artist: ['a1', 'a2'] }), { first: 0 });

    expect(page).toMatchObject({ count: 2, edges: [] });
    expect(db.findMany).not.toHaveBeenCalled();
  });

  it('leaves out a record deleted since the search', async () => {
    db.findMany.mockResolvedValue([{ id: 'a2' }]);

    const { edges } = await SearchResults.artists(results({ artist: ['a1', 'a2'] }), {});

    expect(edges.map(({ node }) => node.id)).toEqual(['a2']);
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
