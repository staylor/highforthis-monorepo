import { inList, sql, type SqlStatement, type TableRow } from 'remix/data-table';

import db from '#/database/db.ts';
import { artists, venues } from '#/database/tables.ts';
import { QUERY_LIMITS } from '#/hardening.ts';
import type { Resolvers, ShowEntityType } from '#types/graphql.ts';

type Artist = TableRow<typeof artists>;
type Venue = TableRow<typeof venues>;

/** An artist or a venue in the show stats, and which of the two it is */
export type ShowEntitySource = (Artist & { type: 'artist' }) | (Venue & { type: 'venue' });

/** An artist's or a venue's attended shows: how many, and when the first and the latest were */
type AttendedCount = {
  id: string;
  count: number;
  firstLocalDate: string;
  lastLocalDate: string;
};

/** How many attended shows each artist or venue has, as the rows a query selects */
async function countAttended(statement: SqlStatement) {
  const { rows = [] } = await db.exec(statement);
  return rows as AttendedCount[];
}

async function getEntityStats<
  TEntity extends Artist | Venue,
  TType extends ShowEntitySource['type'],
>(counts: AttendedCount[], lookup: (ids: string[]) => Promise<TEntity[]>, type: TType) {
  const ids = counts.map((c) => c.id);
  const entities = await lookup(ids);
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  return counts
    .flatMap(({ id, count, firstLocalDate, lastLocalDate }) => {
      const entity = entityMap.get(id);
      // An artist or venue deleted since the count has nothing to show
      return entity
        ? [
            {
              count,
              firstLocalDate,
              lastLocalDate,
              entity: { ...entity, type },
            },
          ]
        : [];
    })
    .sort((a, b) => b.count - a.count || a.entity.name.localeCompare(b.entity.name));
}

/** Every artist or venue with attended shows, the most seen first */
async function loadRankings(entity: ShowEntityType) {
  if (entity.toLowerCase() === 'artist') {
    const counts = await countAttended(sql`
      select sa."artistId" as id, count(*)::int as count,
        min(s."localDate") as "firstLocalDate", max(s."localDate") as "lastLocalDate"
      from "ShowArtist" sa join "Show" s on s.id = sa."showId"
      where s.attended
      group by sa."artistId"
    `);
    return getEntityStats(
      counts,
      (ids) => db.findMany(artists, { where: inList('id', ids) }),
      'artist'
    );
  }

  const counts = await countAttended(sql`
    select "venueId" as id, count(*)::int as count,
      min("localDate") as "firstLocalDate", max("localDate") as "lastLocalDate"
    from "Show"
    where attended
    group by "venueId"
  `);
  return getEntityStats(
    counts,
    (ids) => db.findMany(venues, { where: inList('id', ids) }),
    'venue'
  );
}

const resolvers = {
  ShowEntity: {
    __resolveType(entity) {
      return entity.type === 'artist' ? 'Artist' : 'Venue';
    },
  },
  Query: {
    // A page asks for the leaders and for everyone, so the two share the request's one ranking
    async showStats(_, { entity, first }, context) {
      const rankings = (context.showRankings ??= {});
      const stats = await (rankings[entity] ??= loadRankings(entity));
      // The most seen first, so the first so many are the leaders
      const limit = typeof first === 'number' ? Math.max(0, first) : QUERY_LIMITS.pageSize;
      return stats.slice(0, limit);
    },

    async showTotals() {
      const [{ rows: [shows] = [] }, { rows: [lineups] = [] }] = await Promise.all([
        db.exec(sql`
          select count(*)::int as shows, count(distinct "venueId")::int as venues,
            min("localDate") as "firstLocalDate"
          from "Show"
          where attended
        `),
        db.exec(sql`
          select count(distinct "artistId")::int as artists from "ShowArtist"
          where "showId" in (select id from "Show" where attended)
        `),
      ]);
      const totals = shows as
        | { shows: number; venues: number; firstLocalDate: string | null }
        | undefined;
      return {
        shows: totals?.shows ?? 0,
        artists: (lineups as { artists: number } | undefined)?.artists ?? 0,
        venues: totals?.venues ?? 0,
        firstLocalDate: totals?.firstLocalDate ?? null,
      };
    },
  },
} satisfies Resolvers;

export default resolvers;
