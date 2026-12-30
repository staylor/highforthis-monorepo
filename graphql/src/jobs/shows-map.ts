import { eq, gte, type TableRow } from 'remix/data-table';

import {
  mapDrawing,
  mapPreviewFolder,
  placesMapSnapshot,
  showsMapSnapshot,
  type ShowsMapSnapshot,
} from '@highforthis/shared/areas';
import {
  PLACES_MAPS,
  SHOWS_MAP_FRAMES,
  type PlacesMap,
  type SiteMapId,
} from '@highforthis/shared/shows-map';
import { drawShowsMaps } from '@highforthis/shared/shows-map-drawing';
import { calendarDate } from '@highforthis/shared/time';

import db from '#/database/db.ts';
import { establishments, mapPreviews, shows, venues } from '#/database/tables.ts';
import env from '#/env.ts';
import logger from '#/logger.ts';
import { getBucket, publishesPictures, savePicture } from '#/uploads/adapter.ts';

const THEMES = ['light', 'dark'] as const;

/** Keep superseded preview folders this long so pages rendered just before still load. */
export const PRUNE_AFTER_MS = 15 * 60_000;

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

// The drawing of each map whose pictures this server has saved, or found in the bucket
const saved = new Map<SiteMapId, string>();
// The drawing for which superseded bucket folders have already been pruned
const pruned = new Map<SiteMapId, string>();

async function pruneOldDrawings(id: SiteMapId, keepPath: string, signal?: AbortSignal) {
  if (signal?.aborted) return false;
  try {
    const bucket = await getBucket();
    const [files] = await bucket.getFiles({ prefix: `maps/${id}/` });
    const stale = files.filter((file) => !file.name.startsWith(`${keepPath}/`));
    if (stale.length > 0 && !signal?.aborted) {
      await Promise.all(stale.map((file) => file.delete({ ignoreNotFound: true })));
    }
    return !signal?.aborted;
  } catch (error) {
    if (!signal?.aborted) {
      logger.warn({ err: error, map: id }, "Could not remove old map's pictures");
    }
    return false;
  }
}

/** Removes a map's superseded pictures, where the bucket is this server's to delete from (env.ts) */
async function pruneIfDue(
  id: SiteMapId,
  current: TableRow<typeof mapPreviews>,
  signal?: AbortSignal
) {
  if (!env.GCS_DELETE_REMOVED_MEDIA || pruned.get(id) === current.drawing) return;
  if (Date.now() - new Date(current.updatedAt).getTime() < PRUNE_AFTER_MS) return;
  if (await pruneOldDrawings(id, current.path, signal)) {
    pruned.set(id, current.drawing);
  }
}

/**
 * Draws the pictures that a map starts with, saves them under an immutable folder for their
 * drawing, and records them in `MapPreview`. Clears the row when there are no pins to put on it.
 */
async function prepareMap(
  id: SiteMapId,
  snapshot: ShowsMapSnapshot | undefined,
  signal?: AbortSignal
) {
  if (signal?.aborted) return;
  // Read each time, as another server can replace the row while a deploy has two running
  const existing = await db.find(mapPreviews, id);
  if (signal?.aborted) return;
  if (!snapshot) {
    if (existing) await db.deleteMany(mapPreviews, { where: { id } });
    pruned.delete(id);
    return;
  }

  const drawing = mapDrawing(snapshot);
  const path = mapPreviewFolder(id, drawing);
  const recorded = existing?.drawing === drawing && existing.path === path ? existing : undefined;
  if (recorded && saved.get(id) === drawing) {
    await pruneIfDue(id, recorded, signal);
    return;
  }

  const bucket = await getBucket();
  const fileOf = (frame: string, theme: string) => bucket.file(`${path}/${frame}/${theme}.avif`);
  const exists = await Promise.all(
    SHOWS_MAP_FRAMES.flatMap((frame) =>
      THEMES.map(async (theme) => (await fileOf(frame, theme).exists())[0])
    )
  );
  if (signal?.aborted) return;

  if (exists.some((ok) => !ok)) {
    const pictures = await drawShowsMaps(snapshot, signal);
    if (signal?.aborted) return;
    await Promise.all(
      pictures.map(({ frame, theme, avif }) =>
        savePicture(fileOf(frame, theme), Buffer.from(avif), 'image/avif')
      )
    );
    logger.info({ map: id, path, pins: snapshot.pins.length }, "Saved a map's pictures");
  }
  if (signal?.aborted) return;

  if (!recorded) {
    const current = { drawing, path, updatedAt: new Date() };
    await db
      .query(mapPreviews)
      .upsert({ id, ...current }, { conflictTarget: ['id'], update: current });
    pruned.delete(id);
  }
  saved.set(id, drawing);
  if (recorded) await pruneIfDue(id, recorded, signal);
}

/** The establishments each of the places' maps has */
const ON_PLACES_MAP = {
  all: () => true,
  eats: ({ type }) => type === 'RESTAURANT',
  drinks: ({ type }) => type === 'BAR',
} satisfies Record<PlacesMap, (establishment: { type: string }) => boolean>;

async function updateShowsMap(signal?: AbortSignal) {
  await prepareMap('shows', showsMapSnapshot(await venuesWithShows()), signal);
}

async function updatePlacesMaps(signal?: AbortSignal) {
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
    if (signal?.aborted) return;
    const id: SiteMapId = `places/${map}`;
    const onMap = places.filter(ON_PLACES_MAP[map]);
    try {
      await prepareMap(id, placesMapSnapshot(onMap), signal);
    } catch (error) {
      if (signal?.aborted) return;
      logger.error({ err: error, map: id }, "Could not prepare a map's pictures");
    }
  }
}

type Target = 'shows' | 'places';

let shutdownSignal: AbortSignal | undefined;
// One map drawing at a time across both scheduled ticks and mutation-triggered refreshes
let queue: Promise<void> = Promise.resolve();
const pendingRefresh = new Set<Target>();
let draining: Promise<void> | undefined;

/** Connects mutation-triggered refreshes to the server's shutdown signal. */
export function setMapsAbortSignal(signal: AbortSignal) {
  shutdownSignal = signal;
}

/** The map work the server waits for on shutdown. */
export async function pendingMaps(): Promise<void> {
  await Promise.all([queue, draining]);
}

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function scheduleRefresh(target: Target) {
  if (!publishesPictures() || shutdownSignal?.aborted) return;
  pendingRefresh.add(target);
  if (draining) return;
  draining = (async () => {
    try {
      while (pendingRefresh.size > 0) {
        const signal = shutdownSignal;
        if (signal?.aborted) {
          pendingRefresh.clear();
          return;
        }
        const next: Target = pendingRefresh.has('shows') ? 'shows' : 'places';
        pendingRefresh.delete(next);
        try {
          await serialized(() =>
            next === 'shows' ? updateShowsMap(signal) : updatePlacesMaps(signal)
          );
        } catch (error) {
          if (signal?.aborted) return;
          logger.error(
            { err: error, job: next === 'shows' ? 'shows-map' : 'places-maps' },
            'Scheduled job failed'
          );
        }
      }
    } finally {
      draining = undefined;
    }
  })();
}

/**
 * The shows map's pictures. The map changes with the shows and venues in the admin, or because the
 * day of a show is over.
 */
export const prepareShowsMap = (signal?: AbortSignal) => serialized(() => updateShowsMap(signal));

/** The pictures of the places' maps, which change with the restaurants and bars in the admin */
export const preparePlacesMaps = (signal?: AbortSignal) =>
  serialized(() => updatePlacesMaps(signal));

/** Redraws the shows' map in the background after a show or venue change. */
export const refreshShowsMap = () => scheduleRefresh('shows');

/** Redraws the places' maps in the background after an establishment change. */
export const refreshPlacesMaps = () => scheduleRefresh('places');
