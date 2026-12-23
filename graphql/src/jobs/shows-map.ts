import { createHash } from 'node:crypto';

import type { File } from '@google-cloud/storage';
import { eq, gte } from 'remix/data-table';

import { showsMapSnapshot } from '@highforthis/shared/areas';
import { SHOWS_MAP_FRAMES } from '@highforthis/shared/shows-map';
import { drawShowsMaps, SHOWS_MAP_VERSION } from '@highforthis/shared/shows-map-drawing';
import { calendarDate } from '@highforthis/shared/time';

import db from '#/database/db.ts';
import { shows, venues } from '#/database/tables.ts';
import logger from '#/logger.ts';
import { getBucket } from '#/uploads/adapter.ts';

/** The venues with shows coming up, in the order the site's map has them: the soonest first */
async function venuesWithShows() {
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
  return Array.from(Map.groupBy(rows, ({ venueId }) => venueId).values(), (held) => ({
    ...held[0],
    coordinates: held[0],
    shows: held,
  }));
}

/** The map that a saved picture is of, or nothing when it isn't there */
async function drawingIn(file: File) {
  try {
    const [{ metadata }] = await file.getMetadata();
    return metadata?.drawing;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 404) return undefined;
    throw error;
  }
}

// The map that the saved pictures are of, once this server has looked
let saved: string | undefined;

/**
 * Draws the pictures that the shows map starts with, and saves them over the last ones, if the map
 * has changed: with the shows and venues in the admin, or because the day of a show is over.
 */
export async function prepareShowsMap(signal: AbortSignal) {
  const snapshot = showsMapSnapshot(await venuesWithShows());
  if (!snapshot || signal.aborted) return;
  const drawing = createHash('sha256')
    .update(JSON.stringify([SHOWS_MAP_VERSION, snapshot]))
    .digest('base64url');
  if (drawing === saved) return;

  const bucket = await getBucket();
  // The site has the pictures at the same addresses (web/app/routes.ts)
  const fileOf = (frame: string, theme: string) => bucket.file(`maps/shows/${frame}/${theme}.avif`);
  const drawings = await Promise.all(
    SHOWS_MAP_FRAMES.flatMap((frame) =>
      ['light', 'dark'].map((theme) => drawingIn(fileOf(frame, theme)))
    )
  );
  if (signal.aborted) return;
  if (drawings.some((each) => each !== drawing)) {
    const pictures = await drawShowsMaps(snapshot, signal);
    await Promise.all(
      pictures.map(({ frame, theme, avif }) =>
        fileOf(frame, theme).save(avif, {
          resumable: false,
          metadata: {
            contentType: 'image/avif',
            // The next map takes its place, and the site keeps it for a few minutes itself
            cacheControl: 'no-cache',
            metadata: { drawing },
          },
        })
      )
    );
    logger.info({ venues: snapshot.pins.length }, "Saved the shows map's pictures");
  }
  saved = drawing;
}
