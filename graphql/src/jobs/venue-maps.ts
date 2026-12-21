import { VENUE_MAP_VERSION, venueMapPlace, venueMapRenderer } from '@highforthis/shared/venue-map';

import db from '#/database/db.ts';
import { venues } from '#/database/tables.ts';
import logger from '#/logger.ts';
import { getBucket } from '#/uploads/adapter.ts';

const prefix = `maps/venue/v${VENUE_MAP_VERSION}/`;
const themes = ['light', 'dark'] as const;
type Location = { latitude: number | null; longitude: number | null };

// The bucket is the record of what's been drawn. Keep just the names on the server, so
// answering a venue query never waits on storage. Without the job, web draws its own.
let stored: Set<string> | undefined;

function directory(latitude: number, longitude: number) {
  return prefix + venueMapPlace(latitude, longitude);
}

export function mapPreviewPath({ latitude, longitude }: Location) {
  if (latitude === null || longitude === null) return null;
  const path = directory(latitude, longitude);
  return themes.every((theme) => stored?.has(`${path}/${theme}.webp`)) ? path : null;
}

// One drawing at a time, including when a save comes in during the initial backfill.
let pending = Promise.resolve();
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryAttempt = 0;

function clearRetry() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = undefined;
  }
}

/** Include startup and venue saves in the work the server waits for on shutdown. */
export function pendingVenueMaps() {
  return pending;
}

function enqueue(work: () => Promise<void>, onError?: () => void) {
  pending = pending.then(work).catch((error: unknown) => {
    logger.warn({ err: error }, 'Could not prepare venue maps');
    onError?.();
  });
  return pending;
}

async function drawMissing(locations: Location[], signal?: AbortSignal) {
  if (!stored || signal?.aborted) return;
  const bucket = await getBucket();
  if (signal?.aborted) return;
  const draw = venueMapRenderer();
  for (const { latitude, longitude } of locations) {
    if (signal?.aborted) return;
    if (latitude === null || longitude === null) continue;
    const path = directory(latitude, longitude);
    for (const theme of themes) {
      if (signal?.aborted) return;
      const name = `${path}/${theme}.webp`;
      if (stored.has(name)) continue;
      try {
        const bytes = await draw(latitude, longitude, theme);
        await bucket.file(name).save(bytes, {
          resumable: false,
          metadata: {
            contentType: 'image/webp',
            cacheControl: 'public, max-age=31536000, immutable',
          },
          preconditionOpts: { ifGenerationMatch: 0 },
        });
      } catch (error) {
        // A second instance may have written the very same file while we were drawing.
        if (!(error instanceof Error && 'code' in error && error.code === 412)) {
          logger.warn({ err: error, file: name }, 'Could not save venue map');
          continue;
        }
      }
      stored.add(name);
    }
  }
}

function scheduleStartupRetry(signal?: AbortSignal) {
  if (stored || signal?.aborted || retryTimer) return;
  const delay = Math.min(30_000 * 2 ** retryAttempt, 5 * 60_000);
  retryAttempt++;
  const onAbort = () => clearRetry();
  signal?.addEventListener('abort', onAbort, { once: true });
  retryTimer = setTimeout(() => {
    retryTimer = undefined;
    signal?.removeEventListener('abort', onAbort);
    if (!stored && !signal?.aborted) {
      void backfillVenueMaps(signal);
    }
  }, delay);
  retryTimer.unref?.();
}

/** At startup and daily to pick up missed saves and retry any failed draws. */
export function backfillVenueMaps(signal?: AbortSignal) {
  clearRetry();
  return enqueue(
    async () => {
      if (signal?.aborted) return;
      const bucket = await getBucket();
      if (signal?.aborted) return;
      const [files] = await bucket.getFiles({ prefix, fields: 'items(name),nextPageToken' });
      stored = new Set(files.map((file) => file.name));
      retryAttempt = 0;
      if (signal?.aborted) return;
      const locations = await db.query(venues).select('latitude', 'longitude').all();
      await drawMissing(locations, signal);
    },
    () => scheduleStartupRetry(signal)
  );
}

/** A save needn't wait for the new location's previews. */
export function prepareVenueMaps(venue: Location) {
  if (!stored || venue.latitude === null || venue.longitude === null || mapPreviewPath(venue)) {
    return;
  }
  return enqueue(() => drawMissing([venue]));
}
