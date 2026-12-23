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

/** The width of the site's small tiles, at two pixels to a point */
export const TILE_WIDTH = 220;

/**
 * The name of an upload's tile, from any of its crops' names. The site asks for it by this name
 * (web/app/ui/public/media.ts): it isn't in the media record, as only the site uses it.
 */
export const tileName = (crop: string) => crop.replace(/-\d+x\d+\.\w+$/, `-${TILE_WIDTH}w.webp`);

/** The crop an upload's tile is made from: the narrowest that's wide enough, if there is one. */
export function tileSource<Crop extends { width: number }>(crops: readonly Crop[]) {
  return crops
    .filter(({ width }) => width >= TILE_WIDTH)
    .toSorted((a, b) => a.width - b.width)
    .at(0);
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
