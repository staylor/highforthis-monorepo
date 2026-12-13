import db from '#/database/db.ts';
import { mediaCropSettings } from '#/database/tables.ts';

import type { StorageAdapter } from './adapter.ts';
import { assertMedia } from './mediaTypes.ts';
import Audio from './types/Audio.ts';
import Image from './types/Image.ts';
import type Upload from './types/Upload.ts';
import type { IncomingFile } from './types/Upload.ts';
import Video from './types/Video.ts';

// Saves a file as the kind of upload its MIME type calls for, with an image's crops, and copies
// the results to the bucket. Only images, audio and video are taken.
export async function storeFile(
  file: IncomingFile,
  uploadDir: string,
  adapter?: Pick<StorageAdapter, 'run'>
) {
  assertMedia(file.type);

  let upload: Upload;
  if (file.type.startsWith('image/')) {
    upload = new Image(uploadDir, await db.findMany(mediaCropSettings));
  } else if (file.type.startsWith('audio/')) {
    upload = new Audio(uploadDir);
  } else {
    upload = new Video(uploadDir);
  }

  try {
    const fileData = await upload.save(file);
    if (adapter) {
      await adapter.run(upload.toArray());
    }
    return fileData;
  } finally {
    // Uploads are served from the bucket, so the copies written here have done their job once
    // it has them, or once the upload has failed
    if (adapter) {
      await upload.removeLocalFiles();
    }
  }
}
