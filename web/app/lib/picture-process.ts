import sharp, { type ResizeOptions } from 'sharp';

import { venueMapRenderer, type MapTheme } from '@highforthis/shared/venue-map';

import { DRAWING_FONTS } from './drawing-fonts.ts';
import { drawShowsMap } from './shows-map-drawing.ts';

// No picture is made from the same pixels twice, and libvips' operation cache holds on to hundreds
// of megabytes under steady traffic when the worker never sees a quiet minute.
sharp.cache(false);

// Shared across fallback venue draws in the worker (which exits when idle); tests stub fetch per
// test and need a fresh renderer each time.
const drawVenueMap = venueMapRenderer();

/** Everything the server makes with sharp */
const makers = {
  resize: async (source: Uint8Array, size: ResizeOptions, jpeg = false) => {
    const image = sharp(source).autoOrient();
    image.resize({ ...size, withoutEnlargement: true });
    return jpeg
      ? image.jpeg({ quality: 80, mozjpeg: true }).toBuffer()
      : image.webp({ quality: 75, effort: 4 }).toBuffer();
  },
  venueMap: (latitude: number, longitude: number, theme: MapTheme) =>
    (process.env.NODE_ENV === 'test' ? venueMapRenderer() : drawVenueMap)(
      latitude,
      longitude,
      theme
    ),
  showsMap: drawShowsMap,
};

export type Makers = typeof makers;

interface PictureRequest {
  id: number;
  name: keyof Makers;
  parts: unknown[];
}

export async function make(name: keyof Makers, parts: unknown[]) {
  // For the words on the shows map's previews. The worker has these before sharp loads.
  Object.assign(process.env, DRAWING_FONTS);
  return (makers[name] as (...parts: unknown[]) => Promise<Uint8Array>)(...parts);
}

function sendReply(reply: { id: number; bytes?: Uint8Array; error?: unknown }) {
  if (!process.connected || !process.send) return;
  try {
    process.send(reply);
  } catch {
    // A non-cloneable error shouldn't crash the worker and fail sibling pictures in flight
    const message = reply.error instanceof Error ? reply.error.message : String(reply.error);
    process.send({ id: reply.id, error: new Error(message) });
  }
}

// What pictures.ts starts, and tests don't
if (import.meta.main) {
  process.on('message', async ({ id, name, parts }: PictureRequest) => {
    const reply = await make(name, parts).then(
      (bytes) => ({ id, bytes }),
      (error: unknown) => ({ id, error })
    );
    sendReply(reply);
  });
  // The channel closes when there's nothing left to make, and when the server ends
  process.on('disconnect', () => process.exit());
}
