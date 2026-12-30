// E2E stubs image requests. Lighthouse serves the real renderer's output from a local directory.
// Finish drawing before modifying the database so a failed setup never leaves a test preview.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stdout } from 'node:process';
import { parseArgs } from 'node:util';

import { mapDrawing, mapPreviewFolder } from '@highforthis/shared/areas';
import { drawShowsMaps } from '@highforthis/shared/shows-map-drawing';

import { recordPreview, upcomingShowsMap, withMapPreview } from '#/database/map-previews.ts';
import { createDatabase } from '#/database/postgres.ts';
import { mapPreviews } from '#/database/tables.ts';

import { restoreShowsPreview } from './restore-shows-preview.ts';

const { values } = parseArgs({
  options: {
    restore: { type: 'string' },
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
  params('hostaddr').some((host) => !local(host)) ||
  url.searchParams.has('dbname')
) {
  throw new Error(
    `Refusing to write map previews to ${url.hostname || 'a non-local database'}; use a local PostgreSQL connection.`
  );
}

const db = createDatabase(connectionString);

try {
  if (values.restore !== undefined) {
    await restoreShowsPreview(db, values.restore);
  } else {
    const snapshot = await upcomingShowsMap(db);
    if (snapshot) {
      const drawing = mapDrawing(snapshot);
      const folder = mapPreviewFolder('shows', drawing);
      if (values.out) {
        const pictures = await drawShowsMaps(snapshot);
        for (const { frame, theme, avif } of pictures) {
          const dir = path.join(values.out, folder, frame);
          mkdirSync(dir, { recursive: true });
          writeFileSync(path.join(dir, `${theme}.avif`), avif);
        }
      }
      const change = await withMapPreview(db, 'shows', async (tx, previous) => {
        if (previous?.drawing === drawing && previous.path === folder) return;
        await recordPreview(tx, 'shows', drawing, folder);
        const seeded = await tx.find(mapPreviews, 'shows');
        return { previous, seeded };
      });
      if (change) stdout.write(`${JSON.stringify(change)}\n`);
    }
  }
} finally {
  await db.close();
}
