import { fileURLToPath } from 'node:url';

import sharp, { type ResizeOptions } from 'sharp';

import { venueMapRenderer, type MapTheme } from '@highforthis/shared/venue-map';

import { drawShowsMap } from './shows-map-drawing.ts';

/** Everything the server makes with sharp */
const makers = {
  resize: async (source: Uint8Array, animated: boolean, size: ResizeOptions) => {
    const image = sharp(source, { animated }).autoOrient();
    let { width, height } = size;
    if (width && height) {
      // Keep the target crop ratio on smaller sources instead of letting withoutEnlargement clamp
      // only one side and pull blurred edges back in.
      const meta = await image.metadata();
      if (meta.width && meta.height) {
        const scale = Math.min(1, meta.width / width, meta.height / height);
        width = Math.max(1, Math.floor(width * scale));
        height = Math.max(1, Math.floor(height * scale));
      }
    }
    return image
      .resize({ ...size, width, height, withoutEnlargement: true })
      .webp({ quality: 75, effort: 4 })
      .toBuffer();
  },
  card: (svg: string) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer(),
  venueMap: (latitude: number, longitude: number, theme: MapTheme) =>
    venueMapRenderer()(latitude, longitude, theme),
  showsMap: drawShowsMap,
};

export type Makers = typeof makers;

interface PictureRequest {
  id: number;
  name: keyof Makers;
  parts: unknown[];
}

export async function make(name: keyof Makers, parts: unknown[]) {
  // Words are drawn in the fonts fontconfig finds, and a server's image may have none: each letter
  // then comes out as an empty box. So the share cards and the shows map's previews bring their own
  // font, the site's Inter in `og-fonts`, and are drawn with it alone on every machine. Without the
  // second setting, a Mac would look among its own fonts with Core Text. Both are read once, when
  // the process first draws words.
  process.env.FONTCONFIG_FILE = fileURLToPath(
    new URL('../actions/og-fonts/fonts.conf', import.meta.url)
  );
  process.env.PANGOCAIRO_BACKEND = 'fontconfig';
  return (makers[name] as (...parts: unknown[]) => Promise<Uint8Array>)(...parts);
}

// What pictures.ts starts, and tests don't
if (import.meta.main) {
  process.on('message', async ({ id, name, parts }: PictureRequest) => {
    const reply = await make(name, parts).then(
      (bytes) => ({ id, bytes }),
      (error: unknown) => ({ id, error })
    );
    process.send?.(reply);
  });
  // The channel closes when there's nothing left to make, and when the server ends
  process.on('disconnect', () => process.exit());
}
