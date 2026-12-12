import { standardType, UploadError } from './mediaTypes.ts';

/** Verifies the container and its tracks before the upload is served under its declared MIME type. */
export async function readMediaMetadata(filePath: string, mimeType: string) {
  const [{ fileTypeFromFile }, { parseFile }] = await Promise.all([
    import('file-type'),
    import('music-metadata'),
  ]);
  const detected = await fileTypeFromFile(filePath);
  const container = standardType(detected?.mime.split(';')[0] ?? '');
  const audio = mimeType.startsWith('audio/');
  const invalid = () =>
    new UploadError(415, `${mimeType} upload is not ${audio ? 'audio' : 'video'} that can be read`);

  // An ISO Base Media file can have the same brand for audio-only and video content.
  const mp4 = (type: string) => type === 'audio/mp4' || type === 'video/mp4';
  if (container !== mimeType && !(mp4(container) && mp4(mimeType))) throw invalid();

  const metadata = await parseFile(filePath, { duration: audio });
  const { hasAudio, hasVideo } = metadata.format;
  if (audio ? !hasAudio || hasVideo : !hasVideo) throw invalid();
  return metadata;
}
