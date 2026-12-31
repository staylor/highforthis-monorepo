import logger from '#/logger.ts';
import { publishesPictures } from '#/uploads/adapter.ts';

import { prepareVideoPosters } from './video-posters.ts';
import youtubeData, { type VideoImport } from './youtube.ts';

// The import as the schedule and the admin's button both start it

let shutdownSignal: AbortSignal | undefined;
let imports: Promise<unknown> = Promise.resolve();
let posters: Promise<unknown> = Promise.resolve();

/** Connects the posters that the admin's imports lead to with the server's shutdown signal. */
export function setVideosAbortSignal(signal: AbortSignal) {
  shutdownSignal = signal;
}

/** The imports and posters the server waits for on shutdown. */
export async function pendingVideos(): Promise<void> {
  await imports;
  await posters;
}

/**
 * Imports the videos from YouTube, one import at a time on this server. One that's asked for
 * during another waits and then reads the playlists itself, as the other may have read them before
 * the change it's asked for.
 */
export function importVideos(): Promise<VideoImport> {
  const next = imports.then(youtubeData);
  imports = next.catch(() => {});
  return next;
}

/** Saves new videos' posters in the background, for an import that someone is waiting on. */
export function refreshVideoPosters() {
  const signal = shutdownSignal;
  if (!publishesPictures() || !signal || signal.aborted) return;
  posters = posters
    .then(() => prepareVideoPosters(signal))
    .catch((error: unknown) => logger.error({ err: error }, "Could not prepare videos' posters"));
}
