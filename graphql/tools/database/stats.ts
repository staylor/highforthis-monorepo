import { inList, sql, type SqlStatement } from 'remix/data-table';

import { createDatabase } from '#/database/postgres';
import { artists, venues } from '#/database/tables';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is not set. Add it to graphql/.env or export it first.');
}

const db = createDatabase(connectionString);

/** The IDs and counts a query selects */
async function counts(statement: SqlStatement) {
  const { rows = [] } = await db.exec(statement);
  return rows as { id: string; count: number }[];
}

async function logStats(label: string, table: typeof artists | typeof venues, query: SqlStatement) {
  const results = (await counts(query)).filter(({ count }) => count > 1);
  const rows = results.length
    ? await db.findMany(table, {
        where: inList(
          'id',
          results.map(({ id }) => id)
        ),
      })
    : [];
  const names = new Map(rows.map((row) => [row.id, row.name]));
  const stats = results
    .map((r) => ({ entity: names.get(r.id), count: r.count }))
    .sort((a, b) => b.count - a.count);

  console.log(`${label}:`, stats);
}

try {
  await Promise.all([
    logStats(
      'Artists',
      artists,
      sql`
        select "artistId" as id, count(*)::int as count from "ShowArtist"
        where "showId" in (select id from "Show" where attended)
        group by "artistId"
      `
    ),
    logStats(
      'Venues',
      venues,
      sql`
        select "venueId" as id, count(*)::int as count from "Show"
        where attended
        group by "venueId"
      `
    ),
  ]);
} finally {
  await db.close();
}
