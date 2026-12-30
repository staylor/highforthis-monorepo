import { eq, gte, sql, type Database, type TableRow } from 'remix/data-table';

import { showsMapSnapshot } from '@highforthis/shared/areas';
import type { SiteMapId } from '@highforthis/shared/shows-map';
import { calendarDate } from '@highforthis/shared/time';

import { mapPreviews, shows, venues } from './tables.ts';

export type Preview = TableRow<typeof mapPreviews>;

/** A drawing can come back after being replaced. Its new publication has its own grace period. */
export function samePreview(a: Preview | null, b: Preview | null) {
  return (
    a?.drawing === b?.drawing &&
    a?.path === b?.path &&
    a?.updatedAt.getTime() === b?.updatedAt.getTime()
  );
}

/**
 * Only four maps. Serialize writers across servers, including when a row doesn't exist yet.
 * Readers can still see the last published preview. Keep rendering outside this transaction.
 */
export function withMapPreview<T>(
  db: Database,
  id: SiteMapId,
  work: (tx: Database, current: Preview | null) => Promise<T>
) {
  return db.transaction(async (tx) => {
    await tx.exec(sql`lock table "MapPreview" in share row exclusive mode`);
    return work(tx, await tx.find(mapPreviews, id));
  });
}

export async function recordPreview(tx: Database, id: SiteMapId, drawing: string, path: string) {
  const current = { drawing, path, updatedAt: new Date() };
  await tx
    .query(mapPreviews)
    .upsert({ id, ...current }, { conflictTarget: ['id'], update: current });
}

/** The upcoming venues in the site's order, shared by the publisher and the local test seed. */
export async function upcomingShowsMap(db: Database) {
  const rows = await db
    .query(shows)
    .join(venues, eq(shows.venueId, venues.id))
    .where(gte(shows.localDate, calendarDate(Date.now()).toString()))
    .orderBy(shows.localDate, 'asc')
    .orderBy(shows.localTime, 'asc')
    .orderBy(shows.id, 'asc')
    .select({
      venueId: venues.id,
      name: venues.name,
      city: venues.city,
      latitude: venues.latitude,
      longitude: venues.longitude,
    })
    .all();
  return showsMapSnapshot(
    Array.from(Map.groupBy(rows, ({ venueId }) => venueId).values(), (held) => ({
      ...held[0],
      coordinates: held[0],
      shows: held,
    }))
  );
}
