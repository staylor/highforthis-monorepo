import { OG_HEIGHT, OG_WIDTH, type OgCard } from '#/actions/og.ts';
import type { Locale } from '#/lib/locales.ts';
import { routes } from '#/routes.ts';
import { artworkUrl, uploadUrl } from '#/ui/public/media.ts';

// The picture a link to a page is shared with: one of the pictures the page shows, a section card,
// or the site's own.

/** A picture for a link to a page, wherever the link is shared. */
export interface SharedImage {
  url: string;
  width?: number;
  height?: number;
  /** What it shows, for someone who can't see it. */
  alt?: string;
}

/**
 * The site's own picture, for a page that shows none: its icon beside its name, in the shape a
 * shared link shows a picture in. Both are in its middle, which is what's left of it where a link
 * has a square picture. It's `public/share.png`, and its size here is that file's.
 */
export const siteImage = (site: string, alt: string): SharedImage => ({
  url: `${site}/share.png`,
  width: 1200,
  height: 630,
  alt,
});

/** A generated 1200×630 Open Graph card for a text-first section page in the page's language. */
export const ogCardImage = (
  site: string,
  locale: Locale,
  card: OgCard,
  alt: string
): SharedImage => ({
  url: `${site}${routes.og.href({ locale, card })}`,
  width: OG_WIDTH,
  height: OG_HEIGHT,
  alt,
});

/** About as wide as a shared link shows its picture: a wider one is more to load for nothing. */
const SHARED_WIDTH = 1200;

/**
 * Wider than this is a picture as it was uploaded, which can be a file of several megabytes: a
 * cover at 3000 pixels, a photo as it left the camera. A smaller size is shared instead.
 */
const WIDEST = 2000;

interface Upload {
  destination: string;
  fileName?: string;
  width?: number | null;
  height?: number | null;
  altText?: string | null;
  crops?: readonly { fileName: string; width: number; height?: number | null }[] | null;
}

/**
 * An uploaded picture, in the narrowest of its sizes that's as wide as a shared link shows one,
 * or the widest suitable crop. An image without crops uses its original file.
 */
export function uploadImage(
  upload?: Upload | null,
  alt?: string | null,
  site?: string
): SharedImage | undefined {
  const crops = (upload?.crops ?? []).toSorted((a, b) => a.width - b.width);
  const fitting = crops.filter(({ width }) => width <= WIDEST);
  const crop =
    fitting.find(({ width }) => width >= SHARED_WIDTH) ?? fitting.at(-1) ?? crops[0] ?? upload;
  if (!upload || !crop?.fileName) {
    return undefined;
  }
  return {
    url: uploadUrl(upload.destination, crop.fileName, site),
    width: crop.width ?? undefined,
    height: crop.height ?? undefined,
    alt: upload.altText || alt || undefined,
  };
}

/** How wide an artist's picture is shared: as their page shows it where a point is two pixels. */
const ARTWORK_SIZE = 600;

/**
 * An artist's picture from Apple Music, which fits it within a square of the size asked for. Its
 * own shape isn't known, so its size isn't said.
 */
export const artworkImage = (
  artwork: { url?: string | null } | null | undefined,
  alt: string
): SharedImage | undefined =>
  artwork?.url ? { url: artworkUrl(artwork.url, ARTWORK_SIZE, 'original'), alt } : undefined;

interface Video {
  title: string;
  thumbnails: readonly { url: string; width: number; height: number }[];
}

/** A video's widest picture. */
export function videoImage(video?: Video | null): SharedImage | undefined {
  const thumbnail = video && video.thumbnails.toSorted((a, b) => b.width - a.width)[0];
  return thumbnail
    ? { url: thumbnail.url, width: thumbnail.width, height: thumbnail.height, alt: video.title }
    : undefined;
}
