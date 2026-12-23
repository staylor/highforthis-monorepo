import type { File as BucketFile } from '@google-cloud/storage';
import { and, eq, isNull } from 'remix/data-table';

import { VENUE_MAP_VERSION, venueMapPlace, venueMapRenderer } from '@highforthis/shared/venue-map';

import db from '#/database/db.ts';
import { venues } from '#/database/tables.ts';
import logger from '#/logger.ts';
import { getBucket } from '#/uploads/adapter.ts';

const themes = ['light', 'dark'] as const;

interface VenuePlace {
  id: string;
  latitude: number | null;
  longitude: number | null;
  mapPreviewPath: string | null;
}

/** Matches a venue row only while it is still at the coordinates that were prepared. */
function atCoordinates(id: string, latitude: number | null, longitude: number | null) {
  return and(
    eq('id', id),
    latitude === null ? isNull('latitude') : eq('latitude', latitude),
    longitude === null ? isNull('longitude') : eq('longitude', longitude)
  );
}

/** The folder of the previews at a venue's coordinates, as they're drawn now */
function currentPath({ latitude, longitude }: Omit<VenuePlace, 'id' | 'mapPreviewPath'>) {
  if (latitude === null || longitude === null) return null;
  return `maps/venue/v${VENUE_MAP_VERSION}/${venueMapPlace(latitude, longitude)}`;
}

/**
 * The folder of a venue's saved previews. There's none after a move, until the new place is drawn.
 * An older drawing of the right place will do until then.
 */
export function mapPreviewPath({
  latitude,
  longitude,
  mapPreviewPath: saved,
}: Omit<VenuePlace, 'id'>) {
  if (!saved || latitude === null || longitude === null) return null;
  return saved.endsWith(`/${venueMapPlace(latitude, longitude)}`) ? saved : null;
}

// One drawing at a time, including when a save comes in while the job runs
let pending = Promise.resolve();

/** The work the server waits for on shutdown */
export function pendingVenueMaps() {
  return pending;
}

function enqueue(work: () => Promise<void>) {
  pending = pending.then(work).catch((error: unknown) => {
    logger.warn({ err: error }, 'Could not prepare venue maps');
  });
  return pending;
}

async function savePreview(file: BucketFile, bytes: Buffer) {
  try {
    await file.save(bytes, {
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: {
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    // Another server can finish the same preview while this one is drawing it.
    if (error instanceof Error && 'code' in error && error.code === 412) return;
    throw error;
  }
}

/** Saves the previews these venues are missing, and then where they are. */
async function prepare(places: VenuePlace[], signal?: AbortSignal) {
  const missing = places.filter((venue) => currentPath(venue) !== venue.mapPreviewPath);
  if (missing.length === 0 || signal?.aborted) return;
  const needsBucket = missing.some((venue) => currentPath(venue) !== null);
  const bucket = needsBucket ? await getBucket() : undefined;
  if (signal?.aborted) return;
  const draw = needsBucket ? venueMapRenderer() : undefined;
  for (const { id, latitude, longitude } of missing) {
    if (signal?.aborted) return;
    const path = currentPath({ latitude, longitude });
    try {
      if (path && latitude !== null && longitude !== null && bucket && draw) {
        for (const theme of themes) {
          if (signal?.aborted) return;
          const file = bucket.file(`${path}/${theme}.webp`);
          // Another venue there may have it, or a run that stopped before recording it
          const [exists] = await file.exists();
          if (exists) continue;
          if (signal?.aborted) return;
          const bytes = await draw(latitude, longitude, theme);
          if (signal?.aborted) return;
          await savePreview(file, bytes);
        }
      }
      // Record only while the venue is still at these coordinates, and leave `updatedAt` alone
      if (signal?.aborted) return;
      await db.updateMany(
        venues,
        { mapPreviewPath: path },
        { where: atCoordinates(id, latitude, longitude), touch: false }
      );
    } catch (error) {
      logger.warn({ err: error, venue: id, path }, 'Could not save venue map');
    }
  }
}

/** Prepares every venue without a current preview: at startup, and daily to retry what failed. */
export function prepareMissingVenueMaps(signal?: AbortSignal) {
  return enqueue(async () => {
    if (signal?.aborted) return;
    const places = await db
      .query(venues)
      .select('id', 'latitude', 'longitude', 'mapPreviewPath')
      .all();
    await prepare(places, signal);
  });
}

/** Whether this server may publish: a local copy of the database mustn't write to the live bucket. */
export const publishesVenueMaps = () =>
  process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test';

/**
 * Prepares a saved venue's previews, which its save needn't wait for. The venue is read when its
 * turn comes, as it can have moved again, or back, while another was being drawn.
 */
export function prepareVenueMaps(id: string) {
  if (!publishesVenueMaps()) return;
  return enqueue(async () => {
    const venue = await db.find(venues, id);
    if (venue) await prepare([venue]);
  });
}
