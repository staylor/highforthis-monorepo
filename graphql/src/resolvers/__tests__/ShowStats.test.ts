import type { TableRow } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { artists, venues } from '#/database/tables.ts';
import type { ShowEntityType } from '#types/graphql.ts';

import resolvers from '../ShowStats.ts';

type Artist = TableRow<typeof artists>;
type Venue = TableRow<typeof venues>;

const db = vi.hoisted(() => ({ exec: vi.fn(), findMany: vi.fn() }));

vi.mock('#/database/db.ts', () => ({ default: db }));

describe('showStats', () => {
  const artist = (id: string, name: string) => ({ id, name }) as Artist;
  const venue = (id: string, name: string) => ({ id, name }) as Venue;
  // The schema's enum, which tests can't import: the server only imports its types
  const showStats = (entity: `${ShowEntityType}`, first?: number, context = {}) =>
    resolvers.Query.showStats({}, { entity: entity as ShowEntityType, first }, context);

  // The first and the latest of a count's shows, as Postgres answers them
  const firstLocalDate = '2009-07-04';
  const lastLocalDate = '2025-06-21';
  const counted = (id: string, count: number) => ({ id, count, firstLocalDate, lastLocalDate });
  const dates = { firstLocalDate, lastLocalDate };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('counts the shows seen of each artist, most first, with the first and the latest', async () => {
    db.exec.mockResolvedValue({ rows: [counted('artist-1', 2), counted('artist-2', 5)] });
    db.findMany.mockResolvedValue([artist('artist-1', 'Wilco'), artist('artist-2', 'Spoon')]);

    const stats = await showStats('ARTIST');

    expect(stats).toEqual([
      { count: 5, ...dates, entity: { id: 'artist-2', name: 'Spoon', type: 'artist' } },
      { count: 2, ...dates, entity: { id: 'artist-1', name: 'Wilco', type: 'artist' } },
    ]);
    expect(stats.map(({ entity }) => resolvers.ShowEntity.__resolveType(entity))).toEqual([
      'Artist',
      'Artist',
    ]);
  });

  // The stats page asks for the leaders' artwork, not every artist's
  it('keeps to the most seen when asked for the first so many, ties by name', async () => {
    db.exec.mockResolvedValue({
      rows: [counted('artist-1', 2), counted('artist-2', 5), counted('artist-3', 5)],
    });
    db.findMany.mockResolvedValue([
      artist('artist-1', 'Wilco'),
      artist('artist-2', 'Spoon'),
      artist('artist-3', 'Low'),
    ]);

    const names = async (first?: number) =>
      (await showStats('ARTIST', first)).map(({ entity }) => entity.name);

    await expect(names(2)).resolves.toEqual(['Low', 'Spoon']);
    await expect(names(10)).resolves.toEqual(['Low', 'Spoon', 'Wilco']);
    await expect(names(0)).resolves.toEqual([]);
    await expect(names()).resolves.toEqual(['Low', 'Spoon', 'Wilco']);
  });

  it('includes every ranked artist when the stats page omits first', async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => counted(String(i), 1));
    db.exec.mockResolvedValue({ rows });
    db.findMany.mockResolvedValue(rows.map(({ id }) => artist(id, id)));
    await expect(showStats('ARTIST')).resolves.toHaveLength(rows.length);
  });

  it('shares concurrent rankings per entity only within one request', async () => {
    db.exec.mockResolvedValue({ rows: [counted('one', 2), counted('two', 1)] });
    db.findMany.mockResolvedValue([artist('one', 'First'), artist('two', 'Second')]);
    const context = {};
    const [leaders, everyone, venues] = await Promise.all([
      showStats('ARTIST', 1, context),
      showStats('ARTIST', undefined, context),
      showStats('VENUE', undefined, context),
    ]);
    expect(leaders).toEqual(everyone.slice(0, 1));
    expect(everyone).toHaveLength(2);
    expect(venues[0].entity.type).toBe('venue');
    expect(db.exec).toHaveBeenCalledTimes(2);
    expect(db.findMany).toHaveBeenCalledTimes(2);
    await showStats('ARTIST', 1, {});
    expect(db.exec).toHaveBeenCalledTimes(3);
  });

  // It was answered as just { type: 'venue' }, and Venue.name can't be null, so the whole
  // query failed
  it('leaves out a venue deleted after its shows were counted', async () => {
    db.exec.mockResolvedValue({ rows: [counted('venue-1', 3), counted('venue-gone', 4)] });
    db.findMany.mockResolvedValue([venue('venue-1', 'Brooklyn Steel')]);

    await expect(showStats('VENUE')).resolves.toEqual([
      { count: 3, ...dates, entity: { id: 'venue-1', name: 'Brooklyn Steel', type: 'venue' } },
    ]);
  });
});

describe('showTotals', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('counts the shows, artists and venues, and when the first was', async () => {
    const firstLocalDate = '1989-08-01';
    db.exec.mockImplementation(async (statement) =>
      statement.text.includes('"artistId"')
        ? { rows: [{ artists: 249 }] }
        : { rows: [{ shows: 458, venues: 65, firstLocalDate }] }
    );

    await expect(resolvers.Query.showTotals()).resolves.toEqual({
      shows: 458,
      artists: 249,
      venues: 65,
      firstLocalDate,
    });
  });

  it('has no date before the first show', async () => {
    db.exec.mockImplementation(async (statement) =>
      statement.text.includes('"artistId"')
        ? { rows: [{ artists: 0 }] }
        : { rows: [{ shows: 0, venues: 0, firstLocalDate: null }] }
    );

    await expect(resolvers.Query.showTotals()).resolves.toEqual({
      shows: 0,
      artists: 0,
      venues: 0,
      firstLocalDate: null,
    });
  });
});
