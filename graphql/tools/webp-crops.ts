import { eq } from 'remix/data-table';

import db from '#/database/db.ts';
import { imageUploadCrops, mediaUploads } from '#/database/tables.ts';
import env from '#/env.ts';
import { getBucket } from '#/uploads/adapter.ts';
import { toWebp, webpBeside } from '#/uploads/webpCrops.ts';

// Saves a WebP beside each crop of the older uploads, which are JPEG, PNG or GIF. It's needed once:
// uploads now get WebP crops. Without --write it only reads, and says what it would save:
//   pnpm --filter @highforthis/graphql tools:script:dev tools/webp-crops.ts [--write]
// It never changes a file or a record that's there, so it can be run again.

const AT_ONCE = 4;
const write = process.argv.includes('--write');

const total = { made: 0, there: 0, failed: 0, before: 0, after: 0 };

const urlOf = (name: string) =>
  `https://storage.googleapis.com/${env.GCS_BUCKET}/${name.split('/').map(encodeURIComponent).join('/')}`;

async function save(name: string, webp: Buffer) {
  const bucket = await getBucket();
  await bucket.file(name).save(webp, {
    resumable: false,
    metadata: { contentType: 'image/webp', cacheControl: 'public, max-age=31536000, immutable' },
    preconditionOpts: { ifGenerationMatch: 0 },
  });
}

async function convert(source: string, name: string) {
  const existing = await fetch(urlOf(name), { method: 'HEAD' });
  if (existing.ok) {
    total.there++;
    return;
  }
  // The bucket can't be listed, so it answers 403 for a file it doesn't have
  if (existing.status !== 403 && existing.status !== 404) {
    throw new Error(`HTTP ${existing.status} for ${name}`);
  }
  const response = await fetch(urlOf(source));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const crop = await response.bytes();
  const webp = await toWebp(crop);
  if (write) await save(name, webp);
  total.made++;
  total.before += crop.byteLength;
  total.after += webp.byteLength;
}

try {
  const crops = await db
    .query(imageUploadCrops)
    .join(mediaUploads, eq(imageUploadCrops.mediaId, mediaUploads.id))
    .select({ destination: mediaUploads.destination, fileName: imageUploadCrops.fileName })
    .all();
  const work = crops.flatMap(({ destination, fileName }) => {
    const webp = webpBeside(fileName);
    const folder = destination.split('/').filter(Boolean).join('/');
    return webp ? [{ source: `${folder}/${fileName}`, name: `${folder}/${webp}` }] : [];
  });
  console.log(`${work.length} of ${crops.length} crops are JPEG, PNG or GIF.`);

  const queue = work.values();
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (const { source, name } of queue) {
        try {
          await convert(source, name);
        } catch (error) {
          total.failed++;
          console.error(`${source}: ${(error as Error).message}`);
        }
      }
    })
  );

  const kb = (bytes: number) => `${Math.round(bytes / 1024).toLocaleString('en')} KB`;
  console.log(
    `${write ? 'Saved' : 'Would save'} ${total.made} WebP crops: ${kb(total.after)}, where the crops they're made from are ${kb(total.before)}.`
  );
  console.log(`${total.there} were there already, and ${total.failed} failed.`);
  if (total.failed) process.exitCode = 1;
} finally {
  await db.close();
}
