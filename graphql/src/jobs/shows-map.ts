import {
  mapDrawing,
  mapPreviewFolder,
  placesMapSnapshot,
  type ShowsMapSnapshot,
} from '@highforthis/shared/areas';
import {
  PLACES_MAPS,
  SHOWS_MAP_FRAMES,
  type PlacesMap,
  type SiteMapId,
} from '@highforthis/shared/shows-map';
import { drawShowsMaps, type ShowsMapPicture } from '@highforthis/shared/shows-map-drawing';

import db from '#/database/db.ts';
import {
  recordPreview,
  samePreview,
  upcomingShowsMap,
  withMapPreview,
  type Preview,
} from '#/database/map-previews.ts';
import { establishments, mapPreviews } from '#/database/tables.ts';
import env from '#/env.ts';
import logger from '#/logger.ts';
import { getBucket, publishesPictures, savePicture } from '#/uploads/adapter.ts';

const THEMES = ['light', 'dark'] as const;

/** Keep superseded preview folders this long so pages rendered just before still load. */
export const PRUNE_AFTER_MS = 15 * 60_000;

// Skip repeat checks during a burst of edits, but repair lost files on a later scheduled run.
const RECHECK_AFTER_MS = 5 * 60_000;
const saved = new Map<SiteMapId, { drawing: string; checkedAt: number }>();
const pruned = new Map<SiteMapId, Preview>();

/** Keep the writer lock until every bucket change finishes, even if one fails early. */
async function finishWrites(writes: Promise<unknown>[]) {
  const results = await Promise.allSettled(writes);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason;
}

async function pruneIfDue(id: SiteMapId, expected: Preview, signal?: AbortSignal) {
  if (!env.GCS_DELETE_REMOVED_MEDIA || samePreview(pruned.get(id) ?? null, expected)) return;
  if (Date.now() - expected.updatedAt.getTime() < PRUNE_AFTER_MS || signal?.aborted) return;
  try {
    const bucket = await getBucket();
    const [files] = await bucket.getFiles({ prefix: `maps/${id}/` });
    // Listing can take long enough for another server to publish a drawing, even a previous one.
    // Check again under the same lock the publisher takes before saving or reusing any files.
    const done = await withMapPreview(db, id, async (_, current) => {
      if (signal?.aborted || !samePreview(current, expected)) return false;
      const stale = files.filter(
        (file) => !expected.path || !file.name.startsWith(`${expected.path}/`)
      );
      await finishWrites(stale.map((file) => file.delete({ ignoreNotFound: true })));
      return true;
    });
    if (done) pruned.set(id, expected);
  } catch (error) {
    if (!signal?.aborted) {
      logger.warn({ err: error, map: id }, "Could not remove old map's pictures");
    }
  }
}

async function clearMap(id: SiteMapId, existing: Preview | null, signal?: AbortSignal) {
  saved.delete(id);
  if (!env.GCS_DELETE_REMOVED_MEDIA && !existing) return;
  if (existing?.path === '') return pruneIfDue(id, existing, signal);
  await withMapPreview(db, id, async (tx, current) => {
    if (signal?.aborted || !samePreview(current, existing)) return;
    if (env.GCS_DELETE_REMOVED_MEDIA) {
      // An empty path hides the preview and preserves the removal time across restarts.
      await recordPreview(tx, id, '', '');
    } else {
      await tx.deleteMany(mapPreviews, { where: { id } });
    }
  });
}

/** Publish only if no other server has changed the preview since we took the snapshot. */
async function prepareMap(
  id: SiteMapId,
  existing: Preview | null,
  snapshot: ShowsMapSnapshot | undefined,
  signal?: AbortSignal
) {
  if (signal?.aborted) return;
  if (!snapshot) return clearMap(id, existing, signal);

  const drawing = mapDrawing(snapshot);
  const path = mapPreviewFolder(id, drawing);
  const recorded = existing?.drawing === drawing && existing.path === path ? existing : undefined;
  const checked = saved.get(id);
  if (
    recorded &&
    checked?.drawing === drawing &&
    Date.now() - checked.checkedAt < RECHECK_AFTER_MS
  ) {
    return pruneIfDue(id, recorded, signal);
  }

  const bucket = await getBucket();
  const fileOf = (frame: string, theme: string) => bucket.file(`${path}/${frame}/${theme}.avif`);
  const complete = async () => {
    const exists = await Promise.all(
      SHOWS_MAP_FRAMES.flatMap((frame) =>
        THEMES.map(async (theme) => (await fileOf(frame, theme).exists())[0])
      )
    );
    return exists.every(Boolean);
  };
  // Checking the already published drawing doesn't need a writer lock.
  if (recorded && (await complete())) {
    saved.set(id, { drawing, checkedAt: Date.now() });
    return pruneIfDue(id, recorded, signal);
  }

  const publish = (pictures?: ShowsMapPicture[]) =>
    withMapPreview(db, id, async (tx, current) => {
      if (signal?.aborted || !samePreview(current, existing)) return;
      if (pictures) {
        await finishWrites(
          pictures.map(({ frame, theme, avif }) =>
            savePicture(fileOf(frame, theme), Buffer.from(avif), 'image/avif')
          )
        );
        logger.info({ map: id, path, pins: snapshot.pins.length }, "Saved a map's pictures");
      } else if (!(await complete())) {
        // A previous drawing can be reused. Keep pruning from deleting it between checking
        // the files and publishing the row.
        return 'draw';
      }
      if (signal?.aborted) return;
      if (!recorded) await recordPreview(tx, id, drawing, path);
      return 'saved';
    });

  let result = recorded ? 'draw' : await publish();
  if (result === 'draw' && !signal?.aborted) {
    const pictures = await drawShowsMaps(snapshot, signal);
    if (!signal?.aborted) result = await publish(pictures);
  }
  if (result !== 'saved') return;
  saved.set(id, { drawing, checkedAt: Date.now() });
  if (recorded) await pruneIfDue(id, recorded, signal);
}

/** The establishments each of the places' maps has */
const ON_PLACES_MAP = {
  all: () => true,
  eats: ({ type }) => type === 'RESTAURANT',
  drinks: ({ type }) => type === 'BAR',
} satisfies Record<PlacesMap, (establishment: { type: string }) => boolean>;

async function updateShowsMap(signal?: AbortSignal) {
  const existing = await db.find(mapPreviews, 'shows');
  await prepareMap('shows', existing, await upcomingShowsMap(db), signal);
}

async function updatePlacesMaps(signal?: AbortSignal) {
  const existing = new Map(
    (await db.findMany(mapPreviews)).map((preview) => [preview.id, preview])
  );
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
      await prepareMap(id, existing.get(id) ?? null, placesMapSnapshot(onMap), signal);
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
