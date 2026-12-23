import { eq } from 'remix/data-table';

import db from '#/database/db.ts';
import { imageUploadCrops, mediaUploads } from '#/database/tables.ts';
import env from '#/env.ts';
import { getBucket } from '#/uploads/adapter.ts';
import { TILE_WIDTH, tileName, tileSource, toWebp, webpBeside } from '#/uploads/webpCrops.ts';

// Saves a WebP beside each JPEG, PNG or GIF crop of the older uploads, and a tile for each upload
// that has none. It's needed once: an upload now gets both as it's saved. Without --write it only reads, and says what it would save:
//   pnpm --filter @highforthis/graphql tools:script:dev tools/webp-crops.ts [--write]
// It never changes a file or a record that's there, so it can be run again.

const AT_ONCE = 4;
const FETCH_TIMEOUT_MS = 30_000;
const write = process.argv.includes('--write');

if (!env.GCS_BUCKET) {
  throw new Error('Set GCS_BUCKET to run webp-crops.');
}
const bucketName = env.GCS_BUCKET;

const total = { made: 0, there: 0, failed: 0, before: 0, after: 0 };

const urlOf = (name: string) =>
  `https://storage.googleapis.com/${bucketName}/${name.split('/').map(encodeURIComponent).join('/')}`;

async function save(name: string, webp: Buffer) {
  const bucket = await getBucket();
  await bucket.file(name).save(webp, {
    resumable: false,
    metadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' },
    preconditionOpts: { ifGenerationMatch: 0 },
  });
}

async function convert({ source, name, width }: { source: string; name: string; width?: number }) {
  const existing = await fetch(urlOf(name), {
    method: 'HEAD',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (existing.ok) {
    total.there++;
    return;
  }
  // The bucket can't be listed, so it answers 403 for a file it doesn't have
  if (existing.status !== 403 && existing.status !== 404) {
    throw new Error(`HTTP ${existing.status} for ${name}`);
  }
  const response = await fetch(urlOf(source), { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const crop = await response.bytes();
  const webp = await toWebp(crop, width);
  if (write) await save(name, webp);
  total.made++;
  total.before += crop.byteLength;
  total.after += webp.byteLength;
}

try {
  const crops = await db
    .query(imageUploadCrops)
    .join(mediaUploads, eq(imageUploadCrops.mediaId, mediaUploads.id))
    .select({
      mediaId: imageUploadCrops.mediaId,
      destination: mediaUploads.destination,
      fileName: imageUploadCrops.fileName,
      width: imageUploadCrops.width,
    })
    .all();
  const pathOf = (destination: string, fileName: string) =>
    [...destination.split('/').filter(Boolean), fileName].join('/');
  const older = crops.flatMap(({ destination, fileName }) => {
    const webp = webpBeside(fileName);
    return webp ? [{ source: pathOf(destination, fileName), name: pathOf(destination, webp) }] : [];
  });
  const tiles = Array.from(Map.groupBy(crops, ({ mediaId }) => mediaId).values()).flatMap(
    (ofUpload) => {
      const crop = tileSource(ofUpload);
      if (!crop) return [];
      const { destination, fileName } = crop;
      const tile = tileName(fileName);
      if (!tile) return [];
      return [
        {
          source: pathOf(destination, fileName),
          name: pathOf(destination, tile),
          width: TILE_WIDTH,
        },
      ];
    }
  );
  const work = [...older, ...tiles];
  console.log(`${older.length} of ${crops.length} crops are JPEG, PNG or GIF.`);
  console.log(`${tiles.length} uploads are wide enough for a tile.`);

  const queue = work.values();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (const item of queue) {
        try {
          await convert(item);
        } catch (error) {
          total.failed++;
          console.error(`${item.name}: ${(error as Error).message}`);
        }
      }
    })
  );

  const kb = (bytes: number) => `${Math.round(bytes / 1024).toLocaleString('en')} KB`;
  console.log(
    `${write ? 'Saved' : 'Would save'} ${total.made} WebP files: ${kb(total.after)}, where the crops they're made from are ${kb(total.before)}.`
  );
  console.log(`${total.there} were there already, and ${total.failed} failed.`);
  if (total.failed) process.exitCode = 1;
} finally {
  await db.close();
}
