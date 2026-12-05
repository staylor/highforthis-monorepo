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
 * The file to show an uploaded picture from at `width`: the narrowest of its crops that's as wide,
 * or else its widest, since a crop is never larger than the picture, or else the picture as it was
 * uploaded.
 */
export function cropFor<Crop extends { fileName: string; width: number }>(
  upload: { fileName: string; crops?: readonly Crop[] | null },
  width: number
): { fileName: string } {
  const crops = (upload.crops ?? []).toSorted((a, b) => a.width - b.width);
  return crops.find((crop) => crop.width >= width) ?? crops.at(-1) ?? upload;
}

/** Apple Music's artwork URL at a size: it has {w} and {h} placeholders. */
export const artworkUrl = (url: string, size: number) => url.replace(/\{[wh]\}/g, String(size));
