import {
  and,
  eq,
  gte,
  ilike,
  inList,
  lte,
  or,
  rawSql,
  sql,
  type Predicate,
  type TableColumnName,
  type TableRow,
} from 'remix/data-table';
import { compileWhereClause } from 'remix/data-table/sql-helpers';

import { calendarDate, plainTime } from '@highforthis/shared/time';

import { requireAdmin } from '#/authorization.ts';
import { oncePerTick } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { containing } from '#/database/search.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  artists,
  lineupArtist,
  newId,
  showArtists,
  showLineup,
  shows,
  showVenue,
  venues,
} from '#/database/tables.ts';
import { refreshShowsMap } from '#/jobs/shows-map.ts';
import { resolveSchedule, type Schedule } from '#/show-schedule.ts';
import type { Resolvers } from '#types/graphql.ts';

import { venueBySlug } from './Venue.ts';
import { fillAppleMusicLater } from './utils/appleMusicData.ts';
import { type Connection, parseConnection, emptyConnection } from './utils/collection.ts';
import {
  addList,
  badInput,
  parseInput,
  removeRows,
  replaceList,
  resolveJoin,
  updateRow,
} from './utils/helpers.ts';
import { namedRecords } from './utils/named.ts';
import { bulkCreateShowsSchema, createShowSchema, updateShowSchema } from './validations.ts';

type Show = TableRow<typeof shows>;
type ShowFilter = Predicate<TableColumnName<typeof shows>>;

const showIncludes = { artists: showLineup, venue: showVenue };

/** A show, with its artists and venue when its query loaded them */
export type ShowSource = Show & {
  artists?: Loaded<typeof showLineup>;
  venue?: Loaded<typeof showVenue>;
};

/** What `shows` answers with: a page of shows, and the filter `years` lists the years of. */
export interface ShowConnectionSource extends Connection<ShowSource> {
  // What the shows were filtered by, apart from the selected year, or null when none can match
  filter?: ShowFilter | null;
}

/**
 * Adds each show's venue and artists, as loading `showIncludes` would. That finds the artists with
 * an IN list of every show's ID on ShowArtist.showId, and Postgres plans one by checking each ID
 * against the column's most common values: for the ~550 shows on the history page, planning took
 * 3.5 ms of a 5 ms query. Going through Show's IDs, which have no common values, plans in about
 * 0.4 ms. The rows come in lineup order, which grouping them by show keeps.
 */
export async function includeVenuesAndArtists(page: ShowSource[]) {
  if (page.length === 0) return;
  const showIds = page.map((show) => show.id);
  const [venueRows, { rows = [] }] = await Promise.all([
    db.findMany(venues, { where: inList('id', [...new Set(page.map((show) => show.venueId))]) }),
    db.exec(sql`
      select "showId", "artistId" from "ShowArtist"
      where "showId" in (select id from "Show" where id in ${showIds})
      order by "position"
    `),
  ]);
  const lineups = rows as { showId: string; artistId: string }[];
  const artistRows = lineups.length
    ? await db.findMany(artists, {
        where: inList('id', [...new Set(lineups.map((row) => row.artistId))]),
      })
    : [];

  const venuesById = new Map(venueRows.map((venue) => [venue.id, venue]));
  const artistsById = new Map(artistRows.map((artist) => [artist.id, artist]));
  const lineupsByShow = Map.groupBy(
    lineups.map((row) => ({ ...row, artist: artistsById.get(row.artistId) ?? null })),
    (row) => row.showId
  );
  for (const show of page) {
    Object.assign(show, {
      venue: venuesById.get(show.venueId) ?? null,
      artists: lineupsByShow.get(show.id) ?? [],
    });
  }
}

/** The shows an artist is in */
async function showsOf(artistId: string) {
  const lineups = await db.findMany(showArtists, { where: { artistId } });
  return inList(
    'id',
    lineups.map((row) => row.showId)
  );
}

/**
 * The IDs of the shows an artist is in, by the artist's slug: one query, where finding the artist
 * and then its shows took two, one after the other. An artist's page asks for the shows to come
 * and for the ones attended, and the two share it.
 */
const showIdsBySlug = oncePerTick(async (slug: string) => {
  const lineups = await db
    .query(showArtists)
    .join(artists, eq(artists.id, showArtists.artistId))
    .where(eq(artists.slug, slug))
    .select({ showId: showArtists.showId })
    .all();
  return lineups.map((row) => row.showId);
});

/** Archive years follow the advertised calendar day, including New Year's Eve. */
function inYear(year: number): ShowFilter {
  return and(gte('localDate', `${year}-01-01`), lte('localDate', `${year}-12-31`));
}

/** The year of the newest show the filter matches, the first that `years` lists */
async function newestYear(filter: ShowFilter) {
  const newest = await db
    .query(shows)
    .where(filter)
    .orderBy('localDate', 'desc')
    .select('localDate')
    .first();
  return newest ? Number(newest.localDate.slice(0, 4)) : undefined;
}

/** A filter as a `where` clause, for SQL the query builder can't write, like a date's year */
function whereClause(filter: ShowFilter) {
  const values: unknown[] = [];
  const text = compileWhereClause([filter], {
    quoteIdentifier: (name) => `"${name.replaceAll('"', '""')}"`,
    bindValue(value) {
      values.push(value);
      return '?';
    },
    ilike: 'ilike',
  });
  return rawSql(text, values);
}

function scheduleColumns(schedule: Schedule) {
  try {
    return resolveSchedule(schedule);
  } catch (error) {
    throw badInput(error instanceof Error ? error.message : 'Invalid show schedule');
  }
}

const resolvers = {
  Show: {
    schedule(show) {
      return {
        localDate: show.localDate,
        localTime: show.localTime && plainTime(show.localTime),
        timeZone: show.timeZone,
        startsAt: show.startsAt && new Date(show.startsAt).getTime(),
      };
    },
    artists(show) {
      return resolveJoin(show.artists, 'artist', () =>
        db.findMany(showArtists, {
          where: { showId: show.id },
          orderBy: ['position', 'asc'],
          with: { artist: lineupArtist },
        })
      );
    },
    notes: requireAdmin((show) => show.notes),
    async venue(show) {
      if (show.venue) {
        return show.venue;
      }
      // Every show has a venue
      const venue = await db.find(venues, show.venueId);
      if (!venue) {
        throw new Error(`Show ${show.id} has no venue`);
      }
      return venue;
    },
  },
  ShowConnection: {
    // A field's resolver only gets its own arguments, so the years come from the filter `shows`
    // put on the connection. Postgres lists them, where finding them read every show's date.
    async years({ filter }) {
      if (filter === null) return [];
      const { rows = [] } = await db.exec(sql`
        select distinct extract(year from "localDate")::int as year
        from "Show"${filter ? whereClause(filter) : rawSql('')}
        order by year desc
      `);
      return (rows as { year: number }[]).map(({ year }) => year);
    },
  },
  Query: {
    async shows(_, args) {
      const {
        artist,
        venue,
        latest,
        attended,
        year,
        mostRecentYear,
        search,
        order,
        ...connectionArgs
      } = args;
      if (typeof year === 'number' && (year < 1000 || year > 9999)) {
        throw badInput('`year` must have four digits');
      }
      // Everything but the selected year, so the year picker lists the matching years
      const conditions: ShowFilter[] = [];

      if (attended) {
        conditions.push(eq('attended', true));
      }
      if (latest) {
        // Today's shows, and the ones to come: a show stays listed until its day is over in New
        // York, rather than leaving the moment it starts
        conditions.push(gte('localDate', calendarDate(Date.now()).toString()));
      }

      if (artist?.id) {
        conditions.push(await showsOf(artist.id));
      } else if (artist?.slug) {
        const showIds = await showIdsBySlug(artist.slug);
        // No artist has the slug, or the one that has it is in no shows
        if (showIds.length === 0) {
          return { ...emptyConnection(), filter: null };
        }
        conditions.push(inList('id', showIds));
      }

      if (venue?.id) {
        conditions.push(eq('venueId', venue.id));
      } else if (venue?.slug) {
        const node = await venueBySlug(venue.slug);
        if (node) {
          conditions.push(eq('venueId', node.id));
        } else {
          return { ...emptyConnection(), filter: null };
        }
      }

      if (search) {
        // A show's title, its venue's name, or one of its artists' names
        const pattern = containing(search);
        const [venueMatches, artistMatches] = await Promise.all([
          db.query(venues).where(ilike('name', pattern)).select('id').all(),
          db
            .query(showArtists)
            .join(artists, eq(artists.id, showArtists.artistId))
            .where(ilike(artists.name, pattern))
            .select({ showId: showArtists.showId })
            .all(),
        ]);
        conditions.push(
          or(
            ilike('title', pattern),
            inList(
              'venueId',
              venueMatches.map((match) => match.id)
            ),
            inList(
              'id',
              artistMatches.map((match) => match.showId)
            )
          )
        );
      }

      const filter = and(...conditions);
      const showYear = year || (mostRecentYear ? await newestYear(filter) : undefined);
      const query = db.query(shows).where(showYear ? and(filter, inYear(showYear)) : filter);
      const direction = order === 'ASC' || (!order && latest) ? 'asc' : 'desc';
      const connection = await parseConnection<ShowSource>(
        query,
        // Shows can start at the same time, so the ID keeps their order the same from one page to
        // the next, without which a page can repeat a show and leave one out
        query
          .orderBy('localDate', direction)
          .orderBy('localTime', direction)
          .orderBy('id', direction),
        connectionArgs
      );
      await includeVenuesAndArtists(connection.edges.map(({ node }) => node));
      return { ...connection, filter };
    },

    async show(_, { id, lastAdded }) {
      if (lastAdded) {
        return db.query(shows).with(showIncludes).orderBy('createdAt', 'desc').first();
      }
      if (id) {
        return db.find(shows, id, { with: showIncludes });
      }
      return null;
    },
  },
  Mutation: {
    async bulkCreateShows(_, { input }) {
      const entries = parseInput(bulkCreateShowsSchema, input);
      const newArtists: string[] = [];

      const result = await db.transaction(async (tx) => {
        // A name two artists or two venues have is turned down, not guessed at
        const named = {
          artists: await namedRecords(tx, artists),
          venues: await namedRecords(tx, venues),
        };
        for (const show of entries) {
          const [venueId] = await named.venues.ids([show.venue]);
          const lineup = await named.artists.ids(show.artists);
          const showId = newId();
          await tx.create(shows, {
            id: showId,
            attended: show.attended ?? false,
            ...scheduleColumns(show.schedule),
            venueId,
          });
          await addList(tx, showArtists, { showId }, 'artistId', lineup);
        }

        newArtists.push(...named.artists.added);
        return {
          artistsCreated: named.artists.added.length,
          showsCreated: entries.length,
          venuesCreated: named.venues.added.length,
        };
      });
      fillAppleMusicLater(newArtists);
      refreshShowsMap();
      return result;
    },

    async createShow(_, { input }) {
      const { artists: artistIds, venue, schedule, ...data } = parseInput(createShowSchema, input);
      const id = newId();
      await db.transaction(async (tx) => {
        await tx.create(shows, { ...data, id, ...scheduleColumns(schedule), venueId: venue });
        await addList(tx, showArtists, { showId: id }, 'artistId', artistIds);
      });
      refreshShowsMap();
      return db.find(shows, id, { with: showIncludes });
    },

    async updateShow(_, { id, input }) {
      const validated = parseInput(updateShowSchema, input);
      const { artists: artistIds, venue, schedule, ...data } = validated;
      const timing = schedule ? scheduleColumns(schedule) : null;

      // A lineup that can't be saved, such as one with an artist deleted since, leaves the show
      // as it was rather than without its artists
      const updated = await updateRow(() =>
        db.transaction(async (tx) => {
          if (artistIds !== undefined) {
            await replaceList(tx, showArtists, { showId: id }, 'artistId', artistIds);
          }
          if (!venue && !timing) return tx.update(shows, id, data, { with: showIncludes });

          // Updating locks this show until the transaction completes. Compare with the clock
          // stored on that row so resubmitting it preserves an independently supplied instant.
          const saved = await tx.update(shows, id, data);
          const move = venue && venue !== saved.venueId ? { venueId: venue } : undefined;
          if (
            timing &&
            (typeof schedule?.startsAt === 'number' ||
              saved.localDate !== timing.localDate ||
              (saved.localTime && plainTime(saved.localTime)) !== timing.localTime ||
              saved.timeZone !== timing.timeZone)
          ) {
            return tx.update(shows, id, { ...move, ...timing }, { with: showIncludes });
          }
          if (move) {
            // Moving without a schedule keeps the advertised clock and clears the old venue's zone and instant.
            return tx.update(
              shows,
              id,
              timing ? move : { ...move, timeZone: null, startsAt: null },
              {
                with: showIncludes,
              }
            );
          }
          return tx.find(shows, id, { with: showIncludes });
        })
      );
      refreshShowsMap();
      return updated;
    },

    async removeShow(_, { ids }) {
      const removed = await removeRows(shows, ids);
      if (removed) refreshShowsMap();
      return removed;
    },
  },
} satisfies Resolvers;

export default resolvers;
