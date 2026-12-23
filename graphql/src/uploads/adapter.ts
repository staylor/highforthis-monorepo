import path from 'node:path';

import type { Bucket, File } from '@google-cloud/storage';

import env from '#/env.ts';
import logger from '#/logger.ts';

export interface FileInfo {
  fileName: string;
  destination: string;
}

function hasStorageCredentials() {
  return Boolean(env.GCS_BUCKET && env.GCS_CLIENT_EMAIL && env.GCS_PRIVATE_KEY);
}

// One for the process, as a StorageAdapter is made for each upload: otherwise every upload signed
// the service account in again. A failure is forgotten, so the next upload tries again.
let bucketPromise: Promise<Bucket> | undefined;

// Imported on first use: the client adds about 5 MB of heap to every idle process.
export function getBucket(): Promise<Bucket> {
  const { GCS_BUCKET, GCS_CLIENT_EMAIL, GCS_PRIVATE_KEY } = env;
  if (!GCS_BUCKET || !GCS_CLIENT_EMAIL || !GCS_PRIVATE_KEY) {
    return Promise.reject(
      new Error('Set GCS_BUCKET, GCS_CLIENT_EMAIL and GCS_PRIVATE_KEY to upload media.')
    );
  }
  if (!bucketPromise) {
    const bucket = Promise.all([import('@google-cloud/storage'), import('google-auth-library')])
      .then(([{ Storage }, { JWT }]) => {
        // A JWT client signs in as the service account. Passing the key as `credentials` instead
        // still works, but google-auth-library warns that it's deprecated.
        const authClient = new JWT({
          email: GCS_CLIENT_EMAIL,
          key: GCS_PRIVATE_KEY,
          scopes: ['https://www.googleapis.com/auth/devstorage.read_write'],
        });
        // The client needs the project's ID for most requests, and outside Google Cloud it has
        // nowhere to find one. The account's address has it: name@project.iam.gserviceaccount.com
        const projectId = GCS_CLIENT_EMAIL.split('@')[1]?.split('.')[0];
        return new Storage({ authClient, projectId }).bucket(GCS_BUCKET);
      })
      .catch((error: unknown) => {
        if (bucketPromise === bucket) {
          bucketPromise = undefined;
        }
        throw error;
      });
    bucketPromise = bucket;
  }
  return bucketPromise;
}

/** Whether this server may publish: a local copy of the database mustn't write to the live bucket. */
export const publishesPictures = () =>
  process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test';

/** Saves a picture that never changes, unless another server or an earlier run has saved it. */
export async function savePicture(file: File, bytes: Buffer, contentType = 'image/webp') {
  try {
    await file.save(bytes, {
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: {
        contentType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 412) return;
    throw error;
  }
}

class StorageAdapter {
  constructor(private readonly uploadDir = '') {}

  private bucketPath({ fileName, destination }: FileInfo): string {
    const folder =
      this.uploadDir && path.isAbsolute(destination)
        ? path.relative(this.uploadDir, destination).split(path.sep).join('/')
        : destination;
    return path.posix.join(folder, fileName);
  }

  private async upload(info: FileInfo) {
    const bucket = await getBucket();
    const relativeFile = this.bucketPath(info);
    const filePath = path.join(this.uploadDir, relativeFile);

    // Each upload's name is random and never reused, so browsers and CDNs can keep it for good
    const [file] = await bucket.upload(filePath, {
      destination: relativeFile,
      metadata: { cacheControl: 'public, max-age=31536000, immutable' },
      preconditionOpts: { ifGenerationMatch: 0 },
    });
    logger.info({ file: relativeFile, bucket: bucket.name }, 'Copied an upload to the bucket');

    return { ...info, generation: file.metadata.generation };
  }

  public async run(files: FileInfo[]): Promise<void> {
    // Keep the local sources until every copy has finished, even when one fails.
    const copies = await Promise.allSettled(files.map((file) => this.upload(file)));
    const failure = copies.find((copy) => copy.status === 'rejected');
    if (failure) {
      const written = copies.flatMap((copy) =>
        copy.status === 'fulfilled' && copy.value.generation ? [copy.value] : []
      );
      await this.remove(written);
      throw failure.reason;
    }
  }

  public async remove(files: (FileInfo & { generation?: string | number })[]): Promise<void> {
    if (!files.length || !hasStorageCredentials()) {
      return;
    }
    try {
      const bucket = await getBucket();
      await Promise.all(
        files.map(async (info) => {
          const relativeFile = this.bucketPath(info);
          await bucket
            .file(relativeFile, { generation: info.generation })
            .delete({ ignoreNotFound: true });
        })
      );
    } catch (error) {
      // Named, as their rows are gone by now and nothing else says which files were left behind
      logger.warn(
        { err: error, files: files.map((info) => this.bucketPath(info)) },
        'Could not remove deleted media from the bucket'
      );
    }
  }
}

export { StorageAdapter };

const adapter = (uploadDir = ''): StorageAdapter => new StorageAdapter(uploadDir);

export default adapter;
