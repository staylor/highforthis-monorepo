/** Widths the same-origin `/img/` optimizer accepts. */
export const ALLOWED_IMAGE_WIDTHS = new Set([
  44, 64, 80, 96, 160, 176, 220, 300, 320, 440, 450, 480, 525, 600, 640, 960, 1280,
]);

/** The YouTube pictures it accepts, each at one width: its own. */
export const youtubeWidths = new Map([
  ['mqdefault', 320],
  ['hqdefault', 480],
  ['sddefault', 640],
  ['maxresdefault', 1280],
]);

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

/**
 * Same-origin WebP-optimized URL for an uploaded image when uploads live on an external origin
 * (such as GCS). Falls back to `uploadUrl` for relative mounts or unallowlisted widths.
 */
export const uploadImageUrl = (destination: string, fileName: string, width: number) =>
  ALLOWED_IMAGE_WIDTHS.has(width) && /^https?:\/\//.test(uploadsBase())
    ? `/img/u/${width}/${uploadPath(destination, fileName)}`
    : uploadUrl(destination, fileName);

const youtubeThumbnail = /^https:\/\/i\.ytimg\.com\/vi\/([A-Za-z0-9_-]{11})\/(\w+)\.jpg$/;

/** Rewrites a YouTube thumbnail URL to the same-origin WebP optimizer when its ID/variant match. */
function youtubeOptimizedUrl(url: string) {
  const [, id, variant] = youtubeThumbnail.exec(url) ?? ['', '', ''];
  const width = youtubeWidths.get(variant);
  return width ? `/img/yt/${id}/${variant}/${width}.webp` : url;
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
 * A video's picture, as an `<img>` asks for it: every width YouTube gave us (`srcset` + `sizes`)
 * served same-origin as WebP so phones load the 320–640px frame that fits while wider Retina
 * screens still get 1280px.
 */
export function videoPicture<T extends { url: string; width: number }>(
  thumbnails: readonly T[],
  large = false,
  sizes?: string
): { src?: string; srcset?: string; sizes?: string } {
  const picture = findThumbnail(thumbnails, large);
  if (!picture) {
    return {};
  }
  const candidates = [320, 480, 640, 1280]
    .map((width) => thumbnails.find((t) => t.width === width))
    .filter((t): t is T => Boolean(t));
  const srcset =
    candidates.length > 1
      ? candidates.map((t) => `${youtubeOptimizedUrl(t.url)} ${t.width}w`).join(', ')
      : undefined;
  return {
    src: youtubeOptimizedUrl(picture.url),
    srcset,
    sizes: srcset ? sizes : undefined,
  };
}

/**
 * Whether a video was shot upright: taller than it's wide. One whose shape isn't known is taken
 * to be wide, as most are.
 */
export const isUpright = (aspectRatio?: number | null) =>
  typeof aspectRatio === 'number' && aspectRatio < 1;

/** The shape a video plays in, as width over height: its own, or 16:9 when that isn't known. */
export const playerRatio = (aspectRatio?: number | null) => aspectRatio || 16 / 9;

/** Responsive `sizes` for a video on its own page (`VideoPage`), matching `VideoThumbnail`'s width. */
export const videoPageSizes = (aspectRatio?: number | null) =>
  isUpright(aspectRatio)
    ? '(min-width: 25.5rem) 22.5rem, calc(100vw - 3rem)'
    : '(min-width: 63rem) 60rem, calc(100vw - 3rem)';

/**
 * How wide an upright poster's picture is drawn, for `sizes`. YouTube's pictures are all wide
 * frames with an upright video in their middle, and a poster shows that middle at its own height,
 * so the picture is wider than the poster by the frame's shape over the video's. The frame is
 * taken as 4:3, the shape of the sizes between the narrowest and the widest.
 */
function uprightSizes(aspectRatio: number) {
  const scale = (4 / 3 / aspectRatio).toFixed(2);
  return [
    `(min-width: 64rem) calc(13rem * ${scale})`,
    `(min-width: 48rem) calc(23vw * ${scale})`,
    `(min-width: 40rem) calc(31vw * ${scale})`,
    `calc((100vw - 3.75rem) / 2 * ${scale})`,
  ].join(', ');
}

/** Responsive `sizes` for a video tile in a grid (`Videos` on `/` and `/videos`). */
export const videoTileSizes = (aspectRatio?: number | null, posters = false) =>
  posters && isUpright(aspectRatio)
    ? uprightSizes(playerRatio(aspectRatio))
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

const mzstaticThumb =
  /^https:\/\/(is[1-5]-ssl)\.mzstatic\.com\/(image\/thumb\/[A-Za-z0-9/_.,%-]+)$/;

/**
 * Apple Music's artwork URL at a size: it has {w} and {h} placeholders.
 * Routes `mzstatic.com` artwork through the same-origin WebP optimizer unless `'original'` is
 * requested (for Open Graph / social sharing metadata).
 */
export function artworkUrl(url: string, size: number, format: 'webp' | 'original' = 'webp') {
  const sized = url.replace(/\{[wh]\}/g, String(size));
  if (format !== 'webp' || !ALLOWED_IMAGE_WIDTHS.has(size)) {
    return sized;
  }
  const match = mzstaticThumb.exec(sized);
  if (!match) return sized;
  const [, host, path] = match;
  const webpPath = path.replace(/\.(?:jpe?g|png)$/i, '.webp');
  return webpPath.endsWith('.webp') ? `/img/am/${host}/${size}/${webpPath}` : sized;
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
  const src = artworkUrl(url, 640);
  if (url === cover || !src.startsWith('/img/')) {
    return { src: cover };
  }
  return {
    src,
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
