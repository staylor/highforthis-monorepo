/** The sizes of Apple Music's artwork that the site sends (`/img/am/` in actions/image.ts) */
export const ARTWORK_SIZES = new Set([44, 64, 80, 96, 176, 220, 300, 320, 440, 480, 525, 600, 640]);

/** The widths the CMS saves of a video's poster, by its shape (graphql/src/jobs/video-posters.ts) */
const POSTER_WIDTHS = { wide: [320, 480, 640, 1280], upright: [260, 320, 400] };

/** The public mount for relative upload paths, also compiled into the post editor's browser module. */
export const uploadsBase = () =>
  process.env.UPLOADS_URL ||
  `https://storage.googleapis.com/${process.env.GCS_BUCKET || 'wonderboymusic'}`;

const uploadPath = (destination: string, fileName: string) =>
  [...destination.split('/').filter(Boolean), fileName].map(encodeURIComponent).join('/');

/** RSS and sharing need absolute URLs even when uploads are served from a path on this site. */
export function uploadUrl(destination: string, fileName: string, site?: string) {
  const url = `${uploadsBase().replace(/\/+$/, '')}/${uploadPath(destination, fileName)}`;
  return site ? new URL(url, site).href : url;
}

/** A crop's file name, which ends with the size it was asked for (`-640x0.jpg`), or a tile's */
const cropFile = /-(?:\d+x\d+|\d+w)\.(?:jpe?g|png|gif|webp|avif)$/i;

/** A stored WebP or AVIF as the site sends it, from this origin (`/img/u/` in actions/image.ts). */
export const storedUrl = (destination: string, fileName: string) =>
  /^https?:\/\//.test(uploadsBase())
    ? `/img/u/${uploadPath(destination, fileName)}`
    : uploadUrl(destination, fileName);

/**
 * A crop as the site sends it. The CMS makes crops in WebP, or AVIF from an AVIF. Beside an older
 * one, which kept its upload's format, there's a WebP of the same name
 * (graphql/src/uploads/webpCrops.ts). A picture with no crops is sent as it was uploaded, and so is
 * everything from a relative mount.
 */
export const uploadImageUrl = (destination: string, fileName: string) =>
  cropFile.test(fileName) && /^https?:\/\//.test(uploadsBase())
    ? storedUrl(destination, fileName.replace(/\.(?:jpe?g|png|gif)$/i, '.webp'))
    : uploadUrl(destination, fileName);

/** The widths of the tiles the CMS makes of each upload (graphql/src/uploads/webpCrops.ts) */
const TILE_WIDTHS = [220, 440];

/** An uploaded picture for a box of a width: the first tile that's wide enough, or a crop. */
export function uploadPictureUrl(
  upload: {
    destination: string;
    fileName: string;
    crops?: readonly { fileName: string; width: number }[] | null;
  },
  width: number
) {
  const { fileName, width: cropWidth = 0 } = cropFor(upload, width);
  // The CMS makes no tile of an upload narrower than one
  const tile = TILE_WIDTHS.find((tileWidth) => tileWidth >= width && tileWidth <= cropWidth);
  return uploadImageUrl(
    upload.destination,
    tile ? fileName.replace(cropFile, `-${tile}w.webp`) : fileName
  );
}

/**
 * The thumbnail to show for a video: the widest of the sizes that fit a grid, or, for a video on
 * its own page (`large`), the widest there is.
 */
export const findThumbnail = <T extends { width: number }>(
  thumbnails: readonly T[],
  large = false
) =>
  [...(large ? [1280] : []), 640, 480, 320]
    .map((width) => thumbnails.find((t) => t.width === width))
    .find(Boolean);

/**
 * A video's picture, as an `<img>` asks for it: its saved poster, in the video's own shape, at
 * every width. A video just added has none for a few minutes. Until then it's YouTube's thumbnail,
 * which has black bars or blurred sides around some videos, for the page's box to cut off.
 */
export function videoPicture(
  {
    posterPath,
    thumbnails,
  }: { posterPath?: string | null; thumbnails: readonly { url: string; width: number }[] },
  large = false,
  sizes?: string
): { src?: string; srcset?: string; sizes?: string } {
  if (!posterPath) {
    return { src: findThumbnail(thumbnails, large)?.url };
  }
  const upright = posterPath.includes('/upright/');
  const poster = (width: number) => storedUrl(posterPath, `${width}.webp`);
  return {
    src: poster(upright ? 400 : large ? 1280 : 640),
    srcset: POSTER_WIDTHS[upright ? 'upright' : 'wide']
      .map((width) => `${poster(width)} ${width}w`)
      .join(', '),
    sizes,
  };
}

/**
 * Whether a video was shot upright: taller than it's wide. One whose shape isn't known is taken
 * to be wide, as most are.
 */
export const isUpright = (aspectRatio?: number | null) =>
  typeof aspectRatio === 'number' && aspectRatio < 1;

/** Whether a video is 9:16, as one shot on a phone is, or narrower. */
const fillsPhone = (aspectRatio?: number | null) => (aspectRatio ?? 1) < 0.57;

/** The shape a video plays in, as width over height: its own, or 16:9 when that isn't known. */
export const playerRatio = (aspectRatio?: number | null) => aspectRatio || 16 / 9;

/** Responsive `sizes` for a video on its own page (`VideoPage`), matching `VideoThumbnail`'s width. */
export const videoPageSizes = (aspectRatio?: number | null) =>
  isUpright(aspectRatio)
    ? '(min-width: 25.5rem) 22.5rem, calc(100vw - 3rem)'
    : '(min-width: 63rem) 60rem, calc(100vw - 3rem)';

/** Responsive `sizes` for a video tile in a grid (`Videos` on `/` and `/videos`). */
export const videoTileSizes = (aspectRatio?: number | null) =>
  fillsPhone(aspectRatio)
    ? '(min-width: 64rem) 13rem, (min-width: 48rem) 23vw, (min-width: 40rem) 31vw, calc((100vw - 3.75rem) / 2)'
    : '(min-width: 64rem) 25rem, (min-width: 48rem) 46vw, calc(100vw - 3rem)';

/**
 * The file to show an uploaded picture from at `width`: the narrowest of its crops that's as wide,
 * or else its widest, since a crop is never larger than the picture, or else the picture as it was
 * uploaded.
 */
export function cropFor<Crop extends { fileName: string; width: number }>(
  upload: { fileName: string; crops?: readonly Crop[] | null },
  width: number
): Crop | { fileName: string; width?: undefined; height?: undefined } {
  const crops = (upload.crops ?? []).toSorted((a, b) => a.width - b.width);
  return crops.find((crop) => crop.width >= width) ?? crops.at(-1) ?? { fileName: upload.fileName };
}

/** A picture on Apple's servers, which send each one in the format its name ends with. */
const appleArtwork =
  /^https:\/\/(is[1-5]-ssl)\.mzstatic\.com\/(image\/thumb\/[A-Za-z0-9/_.,%-]+)\.(?:jpe?g|png)$/i;

/**
 * Apple Music's artwork at a size: its URL has {w} and {h} for it. Pages show Apple's own WebP, by
 * way of this origin. A shared link's picture is the `'original'`, because some places can't show a
 * WebP.
 */
export function artworkUrl(url: string, size: number, format: 'webp' | 'original' = 'webp') {
  const sized = url.replace(/\{[wh]\}/g, String(size));
  return format === 'webp' && ARTWORK_SIZES.has(size)
    ? sized.replace(appleArtwork, '/img/am/$1/$2.webp')
    : sized;
}

/** Responsive WebP srcset/src for an artist's 300px square billing artwork. */
export const artistArtworkPicture = (url: string) => ({
  src: artworkUrl(url, 600),
  srcset: [300, 525, 600].map((width) => `${artworkUrl(url, width)} ${width}w`).join(', '),
  sizes: '(max-width: 348px) calc(100vw - 3rem), 300px',
});

/** Responsive WebP picture props for a 640px album cover inside a post, which comes at one size. */
export function albumCoverPicture(cover: string): {
  src: string;
  srcset?: string;
  sizes?: string;
} {
  const url = cover.replace(/\/\d+x\d+([^/.]*\.\w+)$/, '/{w}x{h}$1');
  if (url === cover || !appleArtwork.test(cover)) {
    return { src: cover };
  }
  return {
    src: artworkUrl(url, 640),
    srcset: [320, 480, 640].map((width) => `${artworkUrl(url, width)} ${width}w`).join(', '),
    sizes: '(min-width: 43rem) 40rem, calc(100vw - 3rem)',
  };
}

/** Keeps an external HTTP(S) URL safe for an href, or null for any other scheme. */
export function externalUrl(raw?: string | null): string | null {
  if (!raw || !URL.canParse(raw)) {
    return null;
  }
  const { protocol, hostname, username, password } = new URL(raw);
  return (protocol === 'https:' || protocol === 'http:') && hostname && !username && !password
    ? raw
    : null;
}
