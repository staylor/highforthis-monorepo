/** The public mount for relative upload paths, also compiled into the post editor's browser module. */
export const uploadsBase = () =>
  process.env.UPLOADS_URL ||
  `https://storage.googleapis.com/${process.env.GCS_BUCKET || 'wonderboymusic'}`;

/** RSS and sharing need absolute URLs even when uploads are served from a path on this site. */
export function uploadUrl(destination: string, fileName: string, site?: string) {
  const path = [...destination.split('/').filter(Boolean), fileName]
    .map(encodeURIComponent)
    .join('/');
  const url = `${uploadsBase().replace(/\/+$/, '')}/${path}`;
  return site ? new URL(url, site).href : url;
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
 * so phones load the 320–640px frame that fits a tile while wider Retina screens still get 1280px.
 * A video on its own page (`large`) uses the widest frame directly.
 */
export function videoPicture<T extends { url: string; width: number }>(
  thumbnails: readonly T[],
  large = false,
  sizes?: string
): { src?: string; srcset?: string; sizes?: string } {
  const widest = findThumbnail(thumbnails, true);
  const picture = large ? widest : findThumbnail(thumbnails);
  if (!picture) {
    return {};
  }
  if (large) {
    return { src: picture.url };
  }
  const candidates = [320, 480, 640, 1280]
    .map((width) => thumbnails.find((t) => t.width === width))
    .filter((t): t is T => Boolean(t));
  const srcset =
    candidates.length > 1 ? candidates.map((t) => `${t.url} ${t.width}w`).join(', ') : undefined;
  return {
    src: picture.url,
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

/** Apple Music's artwork URL at a size: it has {w} and {h} placeholders. */
export const artworkUrl = (url: string, size: number) => url.replace(/\{[wh]\}/g, String(size));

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
