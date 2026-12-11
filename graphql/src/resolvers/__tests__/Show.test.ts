import { and, eq, gte, inList, lte, type TableRow } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  artists as artistsTable,
  showArtists as showArtistsTable,
  shows as showsTable,
  venues as venuesTable,
} from '#/database/tables';
import type { ShowEntityType } from '#types/graphql';

import resolvers from '../Show';

type Artist = TableRow<typeof artistsTable>;
type Show = TableRow<typeof showsTable>;
type Venue = TableRow<typeof venuesTable>;

/** A query whose steps each answer the query, as the builder's do */
function chain() {
  const query = {
    all: vi.fn(),
    count: vi.fn(),
    first: vi.fn(),
    join: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
    orderBy: vi.fn(),
    select: vi.fn(),
    where: vi.fn(),
    with: vi.fn(),
  };
  return query;
}

const { db, showsQuery, searchQuery, tx } = vi.hoisted(() => ({
  db: {
    exec: vi.fn(),
    find: vi.fn(),
    findMany: vi.fn(),
    findOne: vi.fn(),
    query: vi.fn(),
    transaction: vi.fn(),
    update: vi.fn(),
  },
  showsQuery: {} as ReturnType<typeof chain>,
  searchQuery: {} as ReturnType<typeof chain>,
  // The shows, and the artists and venues they add, are saved together or not at all
  tx: {
    count: vi.fn(),
    create: vi.fn(),
    createMany: vi.fn(),
    deleteMany: vi.fn(),
    find: vi.fn(),
    findMany: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
  },
}));
const fillAppleMusicLater = vi.hoisted(() => vi.fn());

vi.mock('#/database/db', () => ({ default: db }));
vi.mock('../utils/appleMusicData', () => ({ fillAppleMusicLater }));

/** Resets the mocks, with the shows query and the queries a search makes each answering itself */
function resetMocks() {
  vi.resetAllMocks();
  Object.assign(showsQuery, chain());
  Object.assign(searchQuery, chain());
  for (const query of [showsQuery, searchQuery]) {
    for (const step of ['join', 'limit', 'offset', 'orderBy', 'select', 'where', 'with'] as const) {
      query[step].mockReturnValue(query);
    }
  }
  db.query.mockImplementation((table) => (table === showsTable ? showsQuery : searchQuery));
}

describe('bulkCreateShows', () => {
  beforeEach(() => {
    resetMocks();
    tx.count.mockResolvedValue(0);
    tx.findMany.mockImplementation(async (table, { where }) => {
      if (table === venuesTable) return [{ id: 'venue-1', slug: 'madison-square-garden' }];
      return where.value === 'Phish' ? [{ id: 'artist-phish', slug: 'phish' }] : [];
    });
    tx.findOne.mockResolvedValue(null);
  });

  const shows = [
    {
      artists: ['Phish', 'Goose'],
      schedule: { localDate: '2026-12-30' },
      venue: 'Madison Square Garden',
    },
    {
      artists: ['Goose', 'Geese'],
      schedule: { localDate: '2026-12-31' },
      venue: 'Madison Square Garden',
    },
  ];

  it("looks up Apple Music's data for the artists it added, once they are saved", async () => {
    db.transaction.mockImplementation(async (save) => {
      const result = await save(tx);
      expect(fillAppleMusicLater).not.toHaveBeenCalled();
      return result;
    });

    await expect(resolvers.Mutation.bulkCreateShows({}, { input: shows })).resolves.toEqual({
      artistsCreated: 2,
      showsCreated: 2,
      venuesCreated: 0,
    });
    const added = tx.create.mock.calls
      .filter(([table]) => table === artistsTable)
      .map(([, artist]) => artist);
    expect(added.map(({ name }) => name)).toEqual(['Goose', 'Geese']);
    expect(fillAppleMusicLater).toHaveBeenCalledExactlyOnceWith(added.map(({ id }) => id));
  });

  it('turns down a name two venues share, saying which slugs tell them apart', async () => {
    db.transaction.mockImplementation(async (save) => save(tx));
    tx.findMany.mockImplementation(async (table) =>
      table === venuesTable
        ? [
            { id: 'venue-1', slug: 'the-basement' },
            { id: 'venue-2', slug: 'the-basement-2' },
          ]
        : []
    );

    await expect(
      resolvers.Mutation.bulkCreateShows(
        {},
        {
          input: [
            { artists: ['Wilco'], schedule: { localDate: '2026-12-30' }, venue: 'The Basement' },
          ],
        }
      )
    ).rejects.toThrow(
      'More than one venue is named The Basement. Use the slug of the one you mean instead: the-basement, the-basement-2.'
    );
    expect(tx.create).not.toHaveBeenCalled();
  });

  it('finds a venue by its slug, which a name two venues share can be told apart by', async () => {
    db.transaction.mockImplementation(async (save) => save(tx));
    tx.findMany.mockResolvedValue([]);
    tx.findOne.mockImplementation(async (table, { where }) =>
      table === venuesTable && where.slug === 'the-basement-2' ? { id: 'venue-2' } : null
    );

    await expect(
      resolvers.Mutation.bulkCreateShows(
        {},
        {
          input: [
            { artists: ['Wilco'], schedule: { localDate: '2026-12-30' }, venue: 'the-basement-2' },
          ],
        }
      )
    ).resolves.toEqual({ artistsCreated: 1, showsCreated: 1, venuesCreated: 0 });
    const saved = tx.create.mock.calls.find(([table]) => table === showsTable)?.[1];
    expect(saved).toMatchObject({ venueId: 'venue-2' });
  });

  it('looks nothing up when the shows could not be saved', async () => {
    db.transaction.mockRejectedValue(new Error('Transaction failed'));

    await expect(resolvers.Mutation.bulkCreateShows({}, { input: shows })).rejects.toThrow(
      'Transaction failed'
    );
    expect(fillAppleMusicLater).not.toHaveBeenCalled();
  });
});

describe('updateShow', () => {
  beforeEach(() => {
    resetMocks();
    db.transaction.mockImplementation(async (save) => save(tx));
    tx.update.mockImplementation(async (_table, id, values) => ({ id, ...values }));
  });

  it('keeps the title, notes and URL when only Attended changes', async () => {
    await resolvers.Mutation.updateShow({}, { id: 'show-1', input: { attended: true } });

    expect(tx.update).toHaveBeenLastCalledWith(
      showsTable,
      'show-1',
      { attended: true },
      expect.anything()
    );
    expect(tx.deleteMany).not.toHaveBeenCalled();
  });

  it('clears the fields the edit form sends as null', async () => {
    await resolvers.Mutation.updateShow(
      {},
      { id: 'show-1', input: { attended: false, notes: null, title: null, url: null } }
    );

    expect(tx.update).toHaveBeenLastCalledWith(
      showsTable,
      'show-1',
      { attended: false, notes: null, title: null, url: null },
      expect.anything()
    );
  });

  // The lineup was deleted, then saved again, and a save that failed in between left the show
  // without its artists
  it('replaces the lineup in the same transaction as the show, each artist once', async () => {
    await resolvers.Mutation.updateShow(
      {},
      { id: 'show-1', input: { artists: ['artist-2', 'artist-1', 'artist-2'] } }
    );

    expect(tx.deleteMany).toHaveBeenCalledWith(showArtistsTable, { where: { showId: 'show-1' } });
    expect(tx.createMany).toHaveBeenCalledWith(showArtistsTable, [
      { showId: 'show-1', artistId: 'artist-2', position: 0 },
      { showId: 'show-1', artistId: 'artist-1', position: 1 },
    ]);
  });

  describe('with the schedule the edit form sends', () => {
    // 1:30 AM happens twice on the day the clocks go back, and this show starts at the second
    const saved = {
      id: 'show-1',
      venueId: 'venue-1',
      localDate: '2026-11-01',
      localTime: '01:30:00',
      timeZone: 'America/New_York',
      startsAt: new Date('2026-11-01T06:30:00Z'),
    };
    const schedule = { localDate: '2026-11-01', localTime: '01:30', timeZone: 'America/New_York' };
    const updateShow = (input: Parameters<typeof resolvers.Mutation.updateShow>[1]['input']) =>
      resolvers.Mutation.updateShow({}, { id: 'show-1', input });

    beforeEach(() => {
      tx.update.mockImplementation(async (_table, _id, values) => ({ ...saved, ...values }));
    });

    it("leaves the schedule as it is when an edit doesn't change it", async () => {
      await updateShow({ notes: 'Sold out', venue: 'venue-1', schedule });

      expect(tx.update.mock.calls).toEqual([[showsTable, 'show-1', { notes: 'Sold out' }]]);
      expect(tx.find).toHaveBeenCalledWith(showsTable, 'show-1', expect.anything());
    });

    it('preserves an explicitly resubmitted schedule when moving venues', async () => {
      await updateShow({ venue: 'venue-2', schedule });
      expect(tx.update).toHaveBeenLastCalledWith(
        showsTable,
        'show-1',
        { venueId: 'venue-2' },
        expect.anything()
      );
    });

    it('clears the old zone and start when moving without a schedule', async () => {
      await updateShow({ venue: 'venue-2' });
      expect(tx.update).toHaveBeenLastCalledWith(
        showsTable,
        'show-1',
        { venueId: 'venue-2', timeZone: null, startsAt: null },
        expect.anything()
      );
    });

    it('writes a changed schedule together with the new venue', async () => {
      await updateShow({ venue: 'venue-2', schedule: { ...schedule, localTime: '03:30' } });
      expect(tx.update).toHaveBeenLastCalledWith(
        showsTable,
        'show-1',
        {
          ...schedule,
          localTime: '03:30',
          venueId: 'venue-2',
          startsAt: new Date('2026-11-01T08:30:00Z'),
        },
        expect.anything()
      );
    });
  });
});

// Shows added from a CSV or a venue's listings needed an artist, and these didn't: the edit form's
// save with every artist removed left them out, kept the lineup, and said the show was updated
describe('a show without an artist', () => {
  beforeEach(() => {
    resetMocks();
  });

  const refused = {
    message: 'Invalid input (artists: A show needs an artist)',
    extensions: { code: 'BAD_USER_INPUT' },
  };

  it.each([[[]], [null]])('is turned away when a lineup of %j is saved', async (artists) => {
    await expect(
      resolvers.Mutation.updateShow({}, { id: 'show-1', input: { artists } })
    ).rejects.toMatchObject(refused);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('is turned away when it is added', async () => {
    await expect(
      resolvers.Mutation.createShow(
        {},
        { input: { artists: [], schedule: { localDate: '2027-07-30' }, venue: 'venue-1' } }
      )
    ).rejects.toMatchObject(refused);
    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('shows', () => {
  const show = (id: string, venueId: string) => ({ id, venueId }) as Show;
  const venue = (id: string) => ({ id, name: id }) as Venue;
  const artist = (id: string) => ({ id, name: id }) as Artist;

  beforeEach(() => {
    resetMocks();
    showsQuery.count.mockResolvedValue(3);
    showsQuery.all.mockResolvedValue([
      show('show-1', 'venue-1'),
      show('show-2', 'venue-2'),
      show('show-3', 'venue-1'),
    ]);
    db.exec.mockResolvedValue({
      rows: [
        { showId: 'show-1', artistId: 'artist-1' },
        { showId: 'show-2', artistId: 'artist-2' },
        { showId: 'show-1', artistId: 'artist-3' },
      ],
    });
    db.findMany.mockImplementation(async (table) =>
      table === venuesTable
        ? [venue('venue-1'), venue('venue-2')]
        : [artist('artist-1'), artist('artist-2'), artist('artist-3')]
    );
  });

  const shows = async () => {
    const connection = await resolvers.Query.shows({}, { attended: true, first: 1000 });
    return connection.edges.map(({ node }) => node);
  };

  it('gives each show its venue and artists', async () => {
    const [first, second, third] = await shows();

    await expect(resolvers.Show.venue(first)).resolves.toEqual(venue('venue-1'));
    await expect(resolvers.Show.venue(second)).resolves.toEqual(venue('venue-2'));
    await expect(resolvers.Show.venue(third)).resolves.toEqual(venue('venue-1'));
    expect(resolvers.Show.artists(first)).toEqual([artist('artist-1'), artist('artist-3')]);
    expect(resolvers.Show.artists(second)).toEqual([artist('artist-2')]);
    expect(resolvers.Show.artists(third)).toEqual([]);
    expect(db.find).not.toHaveBeenCalled();
  });

  // Show.venue is non-null, so a venue that can't be found is an error, not null
  it('looks up the venue of a show loaded without it', async () => {
    db.find.mockResolvedValue(venue('venue-2'));

    await expect(resolvers.Show.venue(show('show-2', 'venue-2'))).resolves.toEqual(
      venue('venue-2')
    );
    expect(db.find).toHaveBeenCalledWith(venuesTable, 'venue-2');

    db.find.mockResolvedValue(null);
    await expect(resolvers.Show.venue(show('show-2', 'venue-gone'))).rejects.toThrow(
      'Show show-2 has no venue'
    );
  });

  // An IN list of hundreds of IDs on ShowArtist.showId took Postgres longer to plan than to run
  it("finds the artists through the shows' IDs, and each venue once", async () => {
    await shows();

    expect(showsQuery.with).not.toHaveBeenCalled();
    const [[lineups]] = db.exec.mock.calls;
    expect(lineups.text.replace(/\s+/g, ' ').trim()).toBe(
      'select "showId", "artistId" from "ShowArtist" where "showId" in (select id from "Show" where id in (?, ?, ?)) order by "position"'
    );
    expect(lineups.values).toEqual(['show-1', 'show-2', 'show-3']);
    expect(db.findMany).toHaveBeenCalledWith(venuesTable, {
      where: inList('id', ['venue-1', 'venue-2']),
    });
    expect(db.findMany).toHaveBeenCalledWith(artistsTable, {
      where: inList('id', ['artist-1', 'artist-2', 'artist-3']),
    });
  });

  it('looks nothing up for an empty page', async () => {
    showsQuery.count.mockResolvedValue(0);
    showsQuery.all.mockResolvedValue([]);

    await expect(shows()).resolves.toEqual([]);
    expect(db.exec).not.toHaveBeenCalled();
    expect(db.findMany).not.toHaveBeenCalled();
  });

  // Ten of the history's shows start at the same time as another, and the history comes a page at
  // a time, so each page has to put them in the same order
  it('orders shows that start at the same time by ID', async () => {
    await shows();

    expect(showsQuery.orderBy.mock.calls).toEqual([
      ['localDate', 'desc'],
      ['localTime', 'desc'],
      ['id', 'desc'],
    ]);

    showsQuery.orderBy.mockClear();
    await resolvers.Query.shows({}, { latest: true, first: 50 });

    expect(showsQuery.orderBy.mock.calls).toEqual([
      ['localDate', 'asc'],
      ['localTime', 'asc'],
      ['id', 'asc'],
    ]);
  });

  // A show at 8 PM is still tonight's show at 11:30, so it stays listed until midnight in New York
  it('lists the shows to come from the start of the day in New York', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-07-05T03:30:00Z') });
    try {
      await resolvers.Query.shows({}, { latest: true, first: 50 });
    } finally {
      vi.useRealTimers();
    }

    expect(showsQuery.where).toHaveBeenCalledWith(and(gte('localDate', '2026-07-04')));
  });
});

describe('shows from the most recent year', () => {
  beforeEach(() => {
    resetMocks();
    showsQuery.count.mockResolvedValue(0);
    showsQuery.all.mockResolvedValue([]);
  });

  const in2024 = and(gte('localDate', '2024-01-01'), lte('localDate', '2024-12-31'));

  // The app's history starts with the latest year, without first asking which years there are
  it('keeps to the year of the newest show, which `years` lists first', async () => {
    showsQuery.first.mockResolvedValue({ localDate: '2024-03-01' });

    await resolvers.Query.shows({}, { attended: true, first: 100, mostRecentYear: true });

    const [[newest], [page]] = showsQuery.where.mock.calls;
    expect(newest).toEqual(and(eq('attended', true)));
    expect(showsQuery.orderBy).toHaveBeenNthCalledWith(1, 'localDate', 'desc');
    expect(showsQuery.select).toHaveBeenCalledWith('localDate');
    expect(page).toEqual(and(and(eq('attended', true)), in2024));
  });

  it('keeps the upcoming cutoff when a year is selected', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2024-07-04T12:00:00Z') });
    try {
      await resolvers.Query.shows({}, { latest: true, year: 2024 });
      expect(showsQuery.where).toHaveBeenCalledWith(
        and(and(gte('localDate', '2024-07-04')), in2024)
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps to the year it is given', async () => {
    await resolvers.Query.shows(
      {},
      { attended: true, first: 100, mostRecentYear: true, year: 2024 }
    );

    expect(showsQuery.first).not.toHaveBeenCalled();
    expect(showsQuery.where).toHaveBeenCalledExactlyOnceWith(
      and(and(eq('attended', true)), in2024)
    );
  });

  it("puts a show on New Year's Eve in the year that's ending", async () => {
    showsQuery.first.mockResolvedValue({ localDate: '2024-12-31' });

    await resolvers.Query.shows({}, { attended: true, first: 100, mostRecentYear: true });

    expect(showsQuery.where).toHaveBeenLastCalledWith(and(and(eq('attended', true)), in2024));
  });

  it('turns away a year without four digits', async () => {
    await expect(
      resolvers.Query.shows({}, { attended: true, first: 100, year: 99999 })
    ).rejects.toMatchObject({ extensions: { code: 'BAD_USER_INPUT' } });
    expect(showsQuery.all).not.toHaveBeenCalled();
  });

  // It has four digits, and ends when 10000 starts
  it('answers the shows of 9999', async () => {
    await resolvers.Query.shows({}, { attended: true, first: 100, year: 9999 });

    expect(showsQuery.where).toHaveBeenLastCalledWith(
      and(
        and(eq('attended', true)),
        and(gte('localDate', '9999-01-01'), lte('localDate', '9999-12-31'))
      )
    );
  });

  it('has an empty page when there are no shows at all', async () => {
    showsQuery.first.mockResolvedValue(null);

    const connection = await resolvers.Query.shows(
      {},
      { attended: true, first: 100, mostRecentYear: true }
    );

    expect(showsQuery.where).toHaveBeenLastCalledWith(and(eq('attended', true)));
    expect(connection.edges).toEqual([]);
  });
});

describe('ShowConnection.years', () => {
  beforeEach(() => {
    resetMocks();
    showsQuery.count.mockResolvedValue(0);
    showsQuery.all.mockResolvedValue([]);
    searchQuery.all.mockResolvedValue([]);
    db.exec.mockResolvedValue({ rows: [{ year: 2024 }, { year: 2019 }] });
  });

  /** The years of the shows `args` asks for, and the SQL that asked Postgres for them */
  const years = async (args: Parameters<typeof resolvers.Query.shows>[1]) => {
    const connection = await resolvers.Query.shows({}, { first: 50, ...args });
    const list = await resolvers.ShowConnection.years(connection);
    const [{ text, values }] = db.exec.mock.lastCall ?? [];
    return { list, text: text.replace(/\s+/g, ' ').trim(), values };
  };
  const listing = (where: string) =>
    `select distinct extract(year from "localDate")::int as year from "Show" where ${where} order by year desc`;

  // The app's history asks for the years it can filter by, which once read every show's date
  it('has Postgres list the years of the shows the list was filtered to, newest first', async () => {
    const { list, text, values } = await years({ attended: true });

    expect(list).toEqual([2024, 2019]);
    expect(text).toBe(listing('(("attended" = ?))'));
    expect(values).toEqual([true]);
  });

  it("leaves out the list's dates, so every year stays in the menu", async () => {
    const { text, values } = await years({ attended: true, year: 2019 });

    expect(showsQuery.where.mock.calls[0][0]).toEqual(
      and(
        and(eq('attended', true)),
        and(gte('localDate', '2019-01-01'), lte('localDate', '2019-12-31'))
      )
    );
    expect(text).toBe(listing('(("attended" = ?))'));
    expect(values).toEqual([true]);
  });

  it("keeps to the artist's shows", async () => {
    searchQuery.all.mockResolvedValue([{ showId: 'show-9' }]);

    const { text, values } = await years({ attended: true, artist: { slug: 'wilco' } });

    expect(text).toBe(listing('(("attended" = ?) and ("id" in (?)))'));
    expect(values).toEqual([true, 'show-9']);
  });

  // The filter is written out as SQL, so what was searched for has to stay out of the SQL
  it('sends what was searched for apart from the SQL', async () => {
    const { text, values } = await years({ search: `'; drop table "Show"; --` });

    expect(text).toBe(listing('((("title" ilike ?) or (1 = 0) or (1 = 0)))'));
    expect(values).toEqual([`%'; drop table "Show"; --%`]);
  });

  it('has no years for an artist that does not exist', async () => {
    const connection = await resolvers.Query.shows({}, { artist: { slug: 'nobody' } });

    await expect(resolvers.ShowConnection.years(connection)).resolves.toEqual([]);
    expect(db.exec).not.toHaveBeenCalled();
  });
});

describe("shows by an artist's or a venue's slug", () => {
  beforeEach(() => {
    resetMocks();
    showsQuery.count.mockResolvedValue(0);
    showsQuery.all.mockResolvedValue([]);
  });

  it("finds the artist's shows by the slug in one query, without finding the artist first", async () => {
    searchQuery.all.mockResolvedValue([{ showId: 'show-1' }, { showId: 'show-2' }]);

    await resolvers.Query.shows({}, { artist: { slug: 'wilco' } });

    expect(db.query).toHaveBeenCalledWith(showArtistsTable);
    expect(searchQuery.join).toHaveBeenCalledWith(
      artistsTable,
      eq(artistsTable.id, showArtistsTable.artistId)
    );
    expect(searchQuery.where).toHaveBeenCalledWith(eq(artistsTable.slug, 'wilco'));
    expect(showsQuery.where).toHaveBeenCalledWith(and(inList('id', ['show-1', 'show-2'])));
    expect(db.findOne).not.toHaveBeenCalled();
  });

  // An artist's page asks for the shows to come and for the ones attended
  it("asks once for an artist's shows when two lists of them are wanted together", async () => {
    searchQuery.all.mockResolvedValue([{ showId: 'show-1' }]);

    await Promise.all([
      resolvers.Query.shows({}, { artist: { slug: 'wilco' }, attended: true }),
      resolvers.Query.shows({}, { artist: { slug: 'wilco' }, latest: true }),
    ]);

    expect(searchQuery.all).toHaveBeenCalledTimes(1);
    expect(showsQuery.where).toHaveBeenCalledWith(
      and(eq('attended', true), inList('id', ['show-1']))
    );
  });

  it('asks again for a list wanted later, which sees a show added since', async () => {
    searchQuery.all.mockResolvedValueOnce([{ showId: 'show-1' }]);
    searchQuery.all.mockResolvedValueOnce([{ showId: 'show-1' }, { showId: 'show-2' }]);

    await resolvers.Query.shows({}, { artist: { slug: 'wilco' } });
    await resolvers.Query.shows({}, { artist: { slug: 'wilco' } });

    expect(showsQuery.where).toHaveBeenLastCalledWith(and(inList('id', ['show-1', 'show-2'])));
  });

  it('has an empty page for an artist in no shows, without looking for any', async () => {
    searchQuery.all.mockResolvedValue([]);

    const connection = await resolvers.Query.shows({}, { artist: { slug: 'nobody' } });

    expect(connection).toMatchObject({ count: 0, edges: [], filter: null });
    expect(db.query).not.toHaveBeenCalledWith(showsTable);
  });

  it('finds a venue once when two lists of its shows are wanted together', async () => {
    db.findOne.mockResolvedValue({ id: 'venue-1' });

    await Promise.all([
      resolvers.Query.shows({}, { venue: { slug: 'ryman' }, attended: true }),
      resolvers.Query.shows({}, { venue: { slug: 'ryman' } }),
    ]);

    expect(db.findOne).toHaveBeenCalledExactlyOnceWith(venuesTable, { where: { slug: 'ryman' } });
    expect(showsQuery.where).toHaveBeenCalledWith(
      and(eq('attended', true), eq('venueId', 'venue-1'))
    );
    expect(showsQuery.where).toHaveBeenCalledWith(and(eq('venueId', 'venue-1')));
  });

  it('has an empty page for a venue that does not exist', async () => {
    db.findOne.mockResolvedValue(null);

    const connection = await resolvers.Query.shows({}, { venue: { slug: 'nowhere' } });

    expect(connection).toMatchObject({ count: 0, edges: [], filter: null });
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('showStats', () => {
  const artist = (id: string, name: string) => ({ id, name }) as Artist;
  const venue = (id: string, name: string) => ({ id, name }) as Venue;
  // The schema's enum, which tests can't import: the server only imports its types
  const showStats = (entity: `${ShowEntityType}`, first?: number) =>
    resolvers.Query.showStats({}, { entity: entity as ShowEntityType, first });

  // The first and the latest of a count's shows, as Postgres answers them
  const firstLocalDate = '2009-07-04';
  const lastLocalDate = '2025-06-21';
  const counted = (id: string, count: number) => ({ id, count, firstLocalDate, lastLocalDate });
  const dates = { firstLocalDate, lastLocalDate };

  beforeEach(() => {
    resetMocks();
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
    resetMocks();
  });

  it('counts the shows, artists and venues, and when the first and the latest were', async () => {
    const firstLocalDate = '1989-08-01';
    const lastLocalDate = '2025-06-21';
    db.exec.mockImplementation(async (statement) =>
      statement.text.includes('"artistId"')
        ? { rows: [{ artists: 249 }] }
        : { rows: [{ shows: 458, venues: 65, firstLocalDate, lastLocalDate }] }
    );

    await expect(resolvers.Query.showTotals()).resolves.toEqual({
      shows: 458,
      artists: 249,
      venues: 65,
      firstLocalDate,
      lastLocalDate,
    });
  });

  it('has no dates before the first show', async () => {
    db.exec.mockImplementation(async (statement) =>
      statement.text.includes('"artistId"')
        ? { rows: [{ artists: 0 }] }
        : { rows: [{ shows: 0, venues: 0, firstLocalDate: null, lastLocalDate: null }] }
    );

    await expect(resolvers.Query.showTotals()).resolves.toEqual({
      shows: 0,
      artists: 0,
      venues: 0,
      firstLocalDate: null,
      lastLocalDate: null,
    });
  });
});
