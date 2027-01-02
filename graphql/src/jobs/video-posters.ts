import db from '#/database/db.ts';
import type { Loaded } from '#/database/tables.ts';
import { videos, videoThumbnailRows } from '#/database/tables.ts';
import { videoForUpdate } from '#/database/videos.ts';
import logger from '#/logger.ts';
import { getBucket, savePicture } from '#/uploads/adapter.ts';
import { CROP_WEBP } from '#/uploads/webpCrops.ts';

// Part of each poster's address. Raise it when changing how they're made.
const VERSION = 1;

// The site asks for every width of a video's shape (web/app/ui/public/media.ts)
const WIDTHS = { wide: [320, 480, 640, 1280], upright: [260, 320, 400] };

const youtubePicture = /^https:\/\/i\.ytimg\.com\/vi\/([\w-]+)\/(\w+)\.jpg$/;

const widestPicture = (thumbnails: Loaded<typeof videoThumbnailRows>) =>
  thumbnails.toSorted((a, b) => b.width - a.width)[0]?.url;

interface VideoPoster {
  dataId: string;
  aspectRatio: number | null;
  posterPath: string | null;
}

/**
 * The part of YouTube's picture that has the video in it, which is the middle in the video's own
 * shape. The rest is black bars, or blurred sides around an upright video: one that's 9:16, as a
 * phone shoots, or narrower. Those are cut narrower than 9:16 by a hair, to leave out the sides'
 * edge.
 */
function framing(aspectRatio: number | null) {
  const ratio = aspectRatio || 16 / 9;
  return ratio < 0.57
    ? { folder: 'upright', ratio: 5 / 9, widths: WIDTHS.upright }
    : { folder: `wide-${ratio.toFixed(2)}`, ratio, widths: WIDTHS.wide };
}

/**
 * The folder of a video's saved posters. There's none once the video has another YouTube ID or
 * shape, until its new posters are saved. Older ones will do until then.
 */
export function posterPath({ dataId, aspectRatio, posterPath: saved }: VideoPoster) {
  return saved?.includes(`/${dataId}/${framing(aspectRatio).folder}/`) ? saved : null;
}

/** The middle of a picture in a video's shape, at a width or as wide as the picture has it */
async function toPoster(picture: Uint8Array, ratio: number, width: number) {
  const { default: sharp } = await import('sharp');
  const image = sharp(picture);
  const full = await image.metadata();
  const crop = {
    width: Math.min(full.width, Math.round(full.height * ratio)),
    height: Math.min(full.height, Math.round(full.width / ratio)),
  };
  return image
    .extract({
      ...crop,
      left: Math.floor((full.width - crop.width) / 2),
      top: Math.floor((full.height - crop.height) / 2),
    })
    .resize({ width, withoutEnlargement: true })
    .webp(CROP_WEBP)
    .toBuffer();
}

/** Saves a video's posters if YouTube's picture isn't the one they were made from. */
async function preparePoster(
  video: VideoPoster & { id: string; thumbnails: Loaded<typeof videoThumbnailRows> },
  signal: AbortSignal
) {
  const [url, dataId, name] = youtubePicture.exec(widestPicture(video.thumbnails) ?? '') ?? [];
  // The admin can change the YouTube ID before the import replaces its thumbnails.
  if (!url || dataId !== video.dataId) return false;

  const { folder, ratio, widths } = framing(video.aspectRatio);
  // The path ends with the picture's ETag, which YouTube changes along with the picture: its
  // address stays the same
  const prefix = `posters/v${VERSION}/${video.dataId}/${folder}/${name}-`;
  const saved = video.posterPath?.startsWith(prefix) && video.posterPath.slice(prefix.length);
  const response = await fetch(url, {
    headers: saved ? { 'If-None-Match': `"${saved}"` } : {},
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (response.status === 304) return false;
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(`YouTube returned HTTP ${response.status} for ${url}`);
  }
  const picture = await response.bytes();
  const [, etag = '0'] = /"(\w+)"/.exec(response.headers.get('etag') ?? '') ?? [];
  const path = prefix + etag;
  if (path === video.posterPath) return false;

  const bucket = await getBucket();
  await Promise.all(
    widths.map(async (width) =>
      savePicture(bucket.file(`${path}/${width}.webp`), await toPoster(picture, ratio, width))
    )
  );
  // An import can replace even just the thumbnails during the upload, and another server may
  // have published a newer poster. Leave the immutable files alone if either happened.
  return db.transaction(async (tx) => {
    const current = await videoForUpdate(tx, video.id);
    if (
      !current ||
      current.dataId !== video.dataId ||
      current.aspectRatio !== video.aspectRatio ||
      current.posterPath !== video.posterPath ||
      widestPicture(current.thumbnails) !== url
    ) {
      return false;
    }
    const { affectedRows } = await tx.updateMany(
      videos,
      { posterPath: path },
      { where: { id: video.id }, touch: false }
    );
    return affectedRows > 0;
  });
}

/**
 * Saves the posters of every video that has none, or whose picture on YouTube has changed. YouTube
 * is asked about each video, and sends only the pictures that aren't saved.
 */
export async function prepareVideoPosters(signal: AbortSignal) {
  const rows = await db.query(videos).with({ thumbnails: videoThumbnailRows }).all();
  let saved = 0;
  for (const video of rows) {
    if (signal.aborted) break;
    try {
      if (await preparePoster(video, signal)) saved++;
    } catch (error) {
      if (signal.aborted) break;
      logger.warn({ err: error, video: video.id }, "Could not save a video's posters");
    }
  }
  if (saved) logger.info({ saved }, "Saved videos' posters");
}
