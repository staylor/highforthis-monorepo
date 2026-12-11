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
const MAX_REMOTE_IMAGE_BYTES = 25 * 1024 * 1024;

export async function uploadFromUrl(
  url: string,
  name: string,
  details: { title: string; altText: string }
) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  const mimetype = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
  // Any image the library takes
  const ext = mimetype.startsWith('image/') ? mediaExtension(mimetype) : null;
  if (!response.ok || !ext || !response.body) {
    await response.body?.cancel();
    throw new Error(`Could not download ${url}: HTTP ${response.status}, ${mimetype || 'no type'}`);
  }
  if (Number(response.headers.get('content-length')) > MAX_REMOTE_IMAGE_BYTES) {
    await response.body.cancel();
    throw new Error(`Image at ${url} exceeds 25 MB`);
  }

  let received = 0;
  const body = (response.body as ReadableStream<Uint8Array<ArrayBuffer>>).pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > MAX_REMOTE_IMAGE_BYTES) {
          throw new Error(`Image at ${url} exceeds 25 MB`);
        }
        controller.enqueue(chunk);
      },
    })
  );
  const stored = await storeFile(
    { name: `${name}${ext}`, type: mimetype, stream: () => body },
    uploadDir,
    mediaAdapter(uploadDir)
  );
  return createMediaUpload({ ...stored, ...details });
}
