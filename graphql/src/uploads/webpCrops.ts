import type { WebpOptions } from 'sharp';

/** How crops are compressed: small enough for the site to send them as they are */
export const CROP_WEBP: WebpOptions = { quality: 75, effort: 4 };

/**
 * The WebP saved beside a crop of an older upload, which kept its original's format. Null for one
 * that's WebP or AVIF itself. The media record names only the older crop: a shared link and the
 * Apple Watch, which can't show WebP, still need it.
 */
export function webpBeside(fileName: string): string | null {
  const name = fileName.replace(/\.(?:jpe?g|png|gif)$/i, '.webp');
  return name === fileName ? null : name;
}

/** The widths of the site's tiles: its small ones, and the large one of a post's five */
export const TILE_WIDTHS = [220, 440];

const CROP_SUFFIX = /-\d+x\d+\.(?:jpe?g|png|gif|webp|avif)$/i;

/**
 * The name of an upload's tile, from any of its crops' names, or null when the file name is not a
 * crop. The site asks for it by this name (web/app/ui/public/media.ts): it isn't in the media
 * record, as only the site uses it.
 */
export function tileName(crop: string, width: number): string | null {
  const name = crop.replace(CROP_SUFFIX, `-${width}w.webp`);
  return name === crop ? null : name;
}

/**
 * The tiles an upload gets, each with the crop it's made from: the narrowest that's wide enough. An
 * upload has none that's wider than its crops.
 */
export function tilesOf<Crop extends { fileName: string; width: number }>(crops: readonly Crop[]) {
  const byWidth = crops.toSorted((a, b) => a.width - b.width);
  return TILE_WIDTHS.flatMap((width) => {
    const crop = byWidth.find((candidate) => candidate.width >= width);
    const name = crop && tileName(crop.fileName, width);
    return name ? [{ crop, name, width }] : [];
  });
}

/** As wide as the Apple Watch app shows a picture, in pixels */
const WATCH_WIDTH = 440;

/**
 * The name of the JPEG saved beside a crop for the Apple Watch, which can't show WebP or AVIF, or
 * null for a crop it can show. The site finds it by the crop's name (web/app/actions/image.ts), as
 * the watch asks for the crop: it isn't in the media record.
 */
export function watchName(fileName: string): string | null {
  const name = fileName.replace(/\.(?:webp|avif)$/i, `-${WATCH_WIDTH}w.jpg`);
  return name === fileName ? null : name;
}

/** Makes a crop's JPEG for the watch, of an animation's first frame. */
export async function toWatchJpeg(crop: Uint8Array | string): Promise<Buffer> {
  const { default: sharp } = await import('sharp');
  return sharp(crop)
    .autoOrient()
    .resize({ width: WATCH_WIDTH, withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
}

/** Makes a crop's WebP, at its own width or a narrower one, with every frame of an animation. */
export async function toWebp(crop: Uint8Array | string, width?: number): Promise<Buffer> {
  const { default: sharp } = await import('sharp');
  return sharp(crop, { animated: true })
    .autoOrient()
    .resize({ width, withoutEnlargement: true })
    .webp(CROP_WEBP)
    .toBuffer();
}
