import logger from '#/logger.ts';

import { standardType, UploadError } from './mediaTypes.ts';

// What file-type calls the containers of the ISO Base Media family, by the brand a file leads
// with. One file can go by more than one: an .mp4 can lead with M4V's or 3GPP's brand, and a
// .mov with MP4's. Whether it's audio or video is for its tracks to say.
const ISO_MEDIA = new Set([
  'audio/mp4',
  'video/mp4',
  'video/quicktime',
  'video/x-m4v',
  'video/3gpp',
  'video/3gpp2',
]);

// How far past where it's expected an MP3's first frame can start, as it does after a tag whose
// length is a little off. music-metadata allows as much when it works out a file's type.
const MPEG_OFFSET_TOLERANCE = 10;

/**
 * Verifies the container and its tracks before the upload is served under its declared MIME type.
 * A file that isn't that media is an `UploadError`; anything else thrown is a fault of the server.
 */
export async function readMediaMetadata(filePath: string, mimeType: string) {
  const [{ fileTypeFromFile }, { parseFile }] = await Promise.all([
    import('file-type'),
    import('music-metadata'),
  ]);
  const detected = await fileTypeFromFile(filePath, { mpegOffsetTolerance: MPEG_OFFSET_TOLERANCE });
  const container = standardType(detected?.mime.split(';')[0] ?? '');
  const audio = mimeType.startsWith('audio/');
  const invalid = () =>
    new UploadError(415, `${mimeType} upload is not ${audio ? 'audio' : 'video'} that can be read`);

  const sameFamily = ISO_MEDIA.has(container) && ISO_MEDIA.has(mimeType);
  if (container !== mimeType && !sameFamily) throw invalid();

  const metadata = await parseFile(filePath, { duration: audio }).catch((error: unknown) => {
    // The container is the right one, so most likely the file is damaged. Logged in case it's
    // the parser that is at fault, which the upload's answer wouldn't show.
    logger.warn({ err: error, mimeType }, 'Could not read the tracks of an upload');
    throw invalid();
  });
  const { hasAudio, hasVideo } = metadata.format;
  if (audio ? !hasAudio || hasVideo : !hasVideo) throw invalid();
  return metadata;
}
