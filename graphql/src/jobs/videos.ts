import logger from '#/logger.ts';
import { publishesPictures } from '#/uploads/adapter.ts';

import { prepareVideoPosters } from './video-posters.ts';
import youtubeData, { type VideoImport } from './youtube.ts';

// The import and poster work as startup, the schedule, and the admin's button all start it

let shutdownSignal: AbortSignal | undefined;
let imports: Promise<unknown> = Promise.resolve();
let pendingPosters = false;
let drainingPosters: Promise<void> | undefined;

/** Connects imports and poster runs with the server's shutdown signal. */
export function setVideosAbortSignal(signal: AbortSignal) {
  shutdownSignal = signal;
}

/** The imports and posters the server waits for on shutdown. */
export async function pendingVideos(): Promise<void> {
  while (true) {
    const activeImports = imports;
    const activePosters = drainingPosters;
    await Promise.all([activeImports, activePosters]);
    if (imports === activeImports && drainingPosters === activePosters) return;
  }
}

/**
 * Imports the videos from YouTube, one import at a time on this server. One that's asked for
 * during another waits and then reads the playlists itself, as the other may have read them before
 * the change it's asked for.
 */
export function importVideos(): Promise<VideoImport> {
  const signal = shutdownSignal;
  const next = imports.then(() => {
    if (signal?.aborted) {
      return { added: 0, removed: 0, complete: false };
    }
    return youtubeData(signal);
  });
  imports = next.catch(() => {});
  return next;
}

/**
 * Saves new videos' posters, one run at a time across startup, the schedule, and admin imports.
 * Multiple requests while a run is active coalesce into one follow-up pass.
 */
export function refreshVideoPosters(): Promise<void> {
  const signal = shutdownSignal;
  if (!publishesPictures() || !signal || signal.aborted) return Promise.resolve();
  pendingPosters = true;
  if (drainingPosters) return drainingPosters;
  drainingPosters = (async () => {
    try {
      while (pendingPosters) {
        if (signal.aborted) {
          pendingPosters = false;
          return;
        }
        pendingPosters = false;
        try {
          await prepareVideoPosters(signal);
        } catch (error) {
          if (signal.aborted) return;
          logger.error({ err: error }, "Could not prepare videos' posters");
        }
      }
    } finally {
      drainingPosters = undefined;
    }
  })();
  return drainingPosters;
}
