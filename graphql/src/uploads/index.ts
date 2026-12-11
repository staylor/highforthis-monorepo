import path from 'node:path';

import { storeFile } from './Storage.ts';
import mediaAdapter from './adapter.ts';
import handleUploads, { createMediaUpload } from './handler.ts';
import { mediaExtension } from './mediaTypes.ts';

// Uploads are written here, then copied to the bucket
const uploadDir = path.join(process.cwd(), 'public/uploads');

/** `POST /upload`: stores the files in the `uploads` field and answers with their media IDs. */
export const uploadHandler = ({ request }: { request: Request }) =>
  handleUploads(request, uploadDir);

// Adds an image from the web to the media library, the same way uploading it would
export async function uploadFromUrl(
  url: string,
  name: string,
  details: { title: string; altText: string }
) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  const mimetype = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
  // Any image the library takes
  const ext = mimetype.startsWith('image/') ? mediaExtension(mimetype) : null;
  if (!response.ok || !ext) {
    throw new Error(`Could not download ${url}: HTTP ${response.status}, ${mimetype || 'no type'}`);
  }

  const file = new File([await response.arrayBuffer()], `${name}${ext}`, { type: mimetype });
  const stored = await storeFile(file, uploadDir, mediaAdapter(uploadDir));
  return createMediaUpload({ ...stored, ...details });
}
