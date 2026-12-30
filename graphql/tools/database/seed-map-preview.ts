// Seeds (or clears) the local test database's `MapPreview` row for the current upcoming shows so
// E2E and Lighthouse tests can exercise the static preview path without GCS credentials. With
// `--out <dir>`, also writes tiny valid AVIF placeholders at each frame's 2x pixel size.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stdout } from 'node:process';
import { parseArgs } from 'node:util';

import { eq, gte } from 'remix/data-table';

import { mapDrawing, mapPreviewFolder, showsMapSnapshot } from '@highforthis/shared/areas';
import { SHOWS_MAP_FRAMES, showsMapFrames } from '@highforthis/shared/shows-map';
import { calendarDate } from '@highforthis/shared/time';

import { createDatabase } from '#/database/postgres.ts';
import { mapPreviews, shows, venues } from '#/database/tables.ts';

const { values } = parseArgs({
  options: {
    clear: { type: 'boolean', default: false },
    out: { type: 'string' },
  },
});

const connectionString = process.env.E2E_DATABASE_URL || process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('Set E2E_DATABASE_URL or DATABASE_URL to seed a local map preview.');
}
const url = new URL(connectionString);
const local = (host: string) => ['', 'localhost', '127.0.0.1', '[::1]', '::1'].includes(host);
const params = (key: string) => url.searchParams.getAll(key).flatMap((value) => value.split(','));
if (
  !['postgresql:', 'postgres:'].includes(url.protocol) ||
  !local(url.hostname) ||
  params('host').some((host) => !local(host) && !host.startsWith('/')) ||
  params('hostaddr').some((host) => !local(host))
) {
  throw new Error(
    `Refusing to write map previews to ${url.hostname || 'a non-local database'}; use a local PostgreSQL connection.`
  );
}

const db = createDatabase(connectionString);

try {
  if (values.clear) {
    await db.deleteMany(mapPreviews, { where: { id: 'shows' } });
  } else {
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
    const placed = Array.from(Map.groupBy(rows, ({ venueId }) => venueId).values(), (held) => ({
      ...held[0],
      coordinates: held[0],
      shows: held,
    }));
    const snapshot = showsMapSnapshot(placed);
    if (!snapshot) {
      await db.deleteMany(mapPreviews, { where: { id: 'shows' } });
      stdout.write(`${JSON.stringify(null)}\n`);
    } else {
      const drawing = mapDrawing(snapshot);
      const previewPath = mapPreviewFolder('shows', drawing);
      const updatedAt = new Date();
      await db
        .query(mapPreviews)
        .upsert(
          { id: 'shows', drawing, path: previewPath, updatedAt },
          { conflictTarget: ['id'], update: { drawing, path: previewPath, updatedAt } }
        );
      if (values.out) {
        const { default: sharp } = await import('sharp');
        for (const frame of SHOWS_MAP_FRAMES) {
          const { width, height } = showsMapFrames[frame];
          const dir = path.join(values.out, previewPath, frame);
          mkdirSync(dir, { recursive: true });
          for (const [theme, background] of [
            ['light', { r: 245, g: 245, b: 245 }],
            ['dark', { r: 23, g: 23, b: 23 }],
          ] as const) {
            const avif = await sharp({
              create: { width: width * 2, height: height * 2, channels: 3, background },
            })
              .avif({ quality: 50, effort: 1 })
              .toBuffer();
            writeFileSync(path.join(dir, `${theme}.avif`), avif);
          }
        }
      }
      stdout.write(`${JSON.stringify({ drawing, path: previewPath })}\n`);
    }
  }
} finally {
  await db.close();
}
