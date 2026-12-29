import { createHash } from 'node:crypto';

import type { File } from '@google-cloud/storage';
import { eq, gte } from 'remix/data-table';

import {
  placesMapSnapshot,
  showsMapSnapshot,
  type ShowsMapSnapshot,
} from '@highforthis/shared/areas';
import { PLACES_MAPS, SHOWS_MAP_FRAMES, type PlacesMap } from '@highforthis/shared/shows-map';
import { drawShowsMaps, SHOWS_MAP_VERSION } from '@highforthis/shared/shows-map-drawing';
import { calendarDate } from '@highforthis/shared/time';

import db from '#/database/db.ts';
import { establishments, shows, venues } from '#/database/tables.ts';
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

// The map that each folder's saved pictures are of, once this server has looked
const saved = new Map<string, string>();

/**
 * Draws the pictures that a map starts with, and saves them over the last ones in its folder, if the
 * map has changed. Nothing is drawn, and the last ones stay, when there's nothing to put on it.
 */
async function prepareMap(
  folder: string,
  snapshot: ShowsMapSnapshot | undefined,
  signal: AbortSignal
) {
  if (!snapshot || signal.aborted) return;
  const drawing = createHash('sha256')
    .update(JSON.stringify([SHOWS_MAP_VERSION, snapshot]))
    .digest('base64url');
  if (drawing === saved.get(folder)) return;

  const bucket = await getBucket();
  // The site has the pictures at the same addresses (web/app/routes.ts)
  const fileOf = (frame: string, theme: string) => bucket.file(`${folder}/${frame}/${theme}.avif`);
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
    logger.info({ map: folder, pins: snapshot.pins.length }, "Saved a map's pictures");
  }
  saved.set(folder, drawing);
}

/**
 * The shows map's pictures. The map changes with the shows and venues in the admin, or because the
 * day of a show is over.
 */
export const prepareShowsMap = async (signal: AbortSignal) =>
  prepareMap('maps/shows', showsMapSnapshot(await venuesWithShows()), signal);

/** The establishments each of the places' maps has */
const ON_PLACES_MAP = {
  all: () => true,
  eats: ({ type }) => type === 'RESTAURANT',
  drinks: ({ type }) => type === 'BAR',
} satisfies Record<PlacesMap, (establishment: { type: string }) => boolean>;

/** The pictures of the places' maps, which change with the restaurants and bars in the admin */
export async function preparePlacesMaps(signal: AbortSignal) {
  // In the order the site's maps have them
  const rows = await db
    .query(establishments)
    .orderBy('title', 'asc')
    .orderBy('id', 'asc')
    .select('type', 'title', 'city', 'latitude', 'longitude')
    .all();
  const places = rows.map((row) => ({ ...row, name: row.title, coordinates: row }));
  // One at a time: each drawing takes hundreds of megabytes. Keep going when one fails so a bad
  // drawing doesn't starve the rest.
  for (const map of PLACES_MAPS) {
    if (signal.aborted) return;
    const folder = `maps/places/${map}`;
    const onMap = places.filter(ON_PLACES_MAP[map]);
    try {
      await prepareMap(folder, placesMapSnapshot(onMap), signal);
    } catch (error) {
      if (signal.aborted) return;
      logger.error({ err: error, map: folder }, "Could not prepare a map's pictures");
    }
  }
}
