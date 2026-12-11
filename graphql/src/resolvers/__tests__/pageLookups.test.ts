import { buildSchema, defaultFieldResolver, graphql, type GraphQLFieldResolver } from 'graphql';
import { inList } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  appleMusicData,
  artistFeaturedMedia,
  artists,
  showArtists,
  shows,
  venueFeaturedMedia,
  venueFeaturedMediaUpload,
  venues,
} from '#/database/tables.ts';
import typeDefs from '#/schema/index.ts';

import artistResolvers from '../Artist.ts';
import showResolvers from '../Show.ts';
import venueResolvers from '../Venue.ts';

const db = vi.hoisted(() => ({
  exec: vi.fn(),
  findMany: vi.fn(),
  findOne: vi.fn(),
  query: vi.fn(),
}));

vi.mock('#/database/db.ts', () => ({ default: db }));
vi.mock('../utils/appleMusicData.ts', () => ({
  fillAppleMusic: vi.fn(),
  fillAppleMusicLater: vi.fn(),
  saveAppleMusic: vi.fn(),
}));

const schema = buildSchema(typeDefs);

// The resolvers the server gives the schema, for the types these pages ask for
const types: Record<string, object> = {
  Artist: artistResolvers.Artist,
  Query: { ...artistResolvers.Query, ...showResolvers.Query, ...venueResolvers.Query },
  Show: showResolvers.Show,
  Venue: venueResolvers.Venue,
};
const fieldResolver: GraphQLFieldResolver<unknown, unknown> = (source, args, context, info) => {
  const fields = types[info.parentType.name] as
    | Record<string, GraphQLFieldResolver<unknown, unknown>>
    | undefined;
  return (fields?.[info.fieldName] ?? defaultFieldResolver)(source, args, context, info);
};

/** What the page at a slug asks for, answered as the server would */
const page = (source: string, slug: string) =>
  graphql({ schema, source, variableValues: { slug }, fieldResolver });

// The fields of the web's and the app's queries that reach the database
const artistPage = `
  query Artist($slug: String!) {
    artist(slug: $slug) {
      id
      name
      appleMusic {
        id
      }
    }
    attended: shows(artist: { slug: $slug }, attended: true, first: 100) {
      count
      edges {
        node {
          id
          artists {
            id
          }
          venue {
            id
          }
        }
      }
    }
    shows(artist: { slug: $slug }, first: 100, latest: true) {
      count
    }
  }
`;
const venuePage = `
  query Venue($slug: String!) {
    attended: shows(attended: true, first: 100, venue: { slug: $slug }) {
      count
    }
    shows(first: 100, latest: true, venue: { slug: $slug }) {
      count
    }
    venue(slug: $slug) {
      id
      name
      featuredMedia {
        id
      }
    }
  }
`;

const wilco = { id: 'artist-1', name: 'Wilco', slug: 'wilco' };
const ryman = { id: 'venue-1', name: 'Ryman Auditorium', slug: 'ryman' };
const show = { id: 'show-1', venueId: ryman.id, localDate: '2026-12-31', localTime: null };

/** A query whose steps each answer the query, as the builder's do, and which finds `rows` */
function query(rows: object[]) {
  const steps = {
    all: vi.fn(async () => rows),
    count: vi.fn(async () => rows.length),
    join: vi.fn(),
    leftJoin: vi.fn(),
    limit: vi.fn(),
    offset: vi.fn(),
    orderBy: vi.fn(),
    select: vi.fn(),
    where: vi.fn(),
  };
  const chained = ['join', 'leftJoin', 'limit', 'offset', 'orderBy', 'select', 'where'] as const;
  for (const step of chained) {
    steps[step].mockReturnValue(steps);
  }
  return steps;
}

/** How many queries began on a table */
const queriesOn = (table: object) =>
  db.query.mock.calls.filter(([asked]) => asked === table).length;

/** A database with one show, by Wilco at the Ryman, unless `lineups` says which shows Wilco is in */
function database({ lineups = [{ showId: show.id }] } = {}) {
  vi.resetAllMocks();
  // Wilco's lineups, no Apple Music data, and the show. Each query finds its own rows, since a
  // page of shows is given its venues and artists.
  const found = new Map<object, object[]>([
    [showArtists, lineups],
    [appleMusicData, []],
  ]);
  db.query.mockImplementation((table) => query(found.get(table) ?? [{ ...show }]));
  db.exec.mockResolvedValue({ rows: [{ showId: show.id, artistId: wilco.id }] });
  db.findOne.mockImplementation(async (table, { where }) => {
    const found = table === artists ? wilco : ryman;
    return where.slug === found.slug ? found : null;
  });
  db.findMany.mockImplementation(async (table) => {
    if (table === artists) return [wilco];
    return table === venues ? [ryman] : [];
  });
}

describe("an artist's page", () => {
  beforeEach(() => database());

  it('answers the artist, the shows attended and the shows to come', async () => {
    const { data, errors } = await page(artistPage, 'wilco');

    expect(errors).toBeUndefined();
    expect(data).toEqual({
      artist: { id: 'artist-1', name: 'Wilco', appleMusic: null },
      attended: {
        count: 1,
        edges: [
          { node: { id: 'show-1', artists: [{ id: 'artist-1' }], venue: { id: 'venue-1' } } },
        ],
      },
      shows: { count: 1 },
    });
  });

  it('finds the artist once, and which shows the artist is in once', async () => {
    await page(artistPage, 'wilco');

    expect(db.findOne).toHaveBeenCalledExactlyOnceWith(artists, { where: { slug: 'wilco' } });
    expect(queriesOn(showArtists)).toBe(1);
    // each list of shows counts its shows and loads a page of them
    expect(queriesOn(shows)).toBe(2);
  });

  it("loads the artist's Apple Music data, which it asks for, and not the media, which it doesn't", async () => {
    await page(artistPage, 'wilco');

    expect(queriesOn(appleMusicData)).toBe(1);
    expect(db.findMany.mock.calls.map(([table]) => table)).not.toContain(artistFeaturedMedia);
  });

  it('looks for no shows when no artist has the slug', async () => {
    database({ lineups: [] });

    const { data, errors } = await page(artistPage, 'nobody');

    expect(errors).toBeUndefined();
    expect(data).toEqual({
      artist: null,
      attended: { count: 0, edges: [] },
      shows: { count: 0 },
    });
    expect(queriesOn(shows)).toBe(0);
  });
});

describe("a venue's page", () => {
  beforeEach(() => database());

  it('finds the venue once for the venue and both lists of its shows', async () => {
    const { data, errors } = await page(venuePage, 'ryman');

    expect(errors).toBeUndefined();
    expect(data).toEqual({
      attended: { count: 1 },
      shows: { count: 1 },
      venue: { id: 'venue-1', name: 'Ryman Auditorium', featuredMedia: [] },
    });
    expect(db.findOne).toHaveBeenCalledExactlyOnceWith(venues, { where: { slug: 'ryman' } });
  });

  it("loads the venue's media when the page asks for them", async () => {
    await page(venuePage, 'ryman');

    expect(db.findMany).toHaveBeenCalledWith(venueFeaturedMedia, {
      where: inList('venueId', ['venue-1']),
      orderBy: ['position', 'asc'],
      with: { media: venueFeaturedMediaUpload },
    });
  });

  it('looks for no shows when no venue has the slug', async () => {
    const { data, errors } = await page(venuePage, 'nowhere');

    expect(errors).toBeUndefined();
    expect(data).toEqual({
      attended: { count: 0 },
      shows: { count: 0 },
      venue: null,
    });
    expect(db.findOne).toHaveBeenCalledExactlyOnceWith(venues, { where: { slug: 'nowhere' } });
    expect(db.query).not.toHaveBeenCalled();
  });
});
