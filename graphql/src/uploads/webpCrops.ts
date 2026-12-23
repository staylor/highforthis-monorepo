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

/** Makes a crop's WebP, with every frame of an animation. */
export async function toWebp(crop: Uint8Array): Promise<Buffer> {
  const { default: sharp } = await import('sharp');
  return sharp(crop, { animated: true }).autoOrient().webp(CROP_WEBP).toBuffer();
}
