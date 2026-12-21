import { renderShowsMapImage, rememberShowsMap } from '#/actions/shows-map.ts';
import { createGraphQLClient, type GraphQLClient } from '#/lib/graphql.ts';
import { logger } from '#/lib/logger.ts';
import { SHOWS_MAP_FRAMES } from '#/ui/public/shows-map-pins.ts';

import { showsMapSnapshot, venuesWithShows } from './map.tsx';

/** The shows coming up change in the admin, and when the day of one is over. */
const CHECK_EVERY_MS = 5 * 60_000;

/**
 * Draws every preview of the shows map that isn't drawn yet. It's one at a time, which leaves a turn
 * for a reader's. Rejects when any of them couldn't be drawn, once it has tried them all.
 */
export async function drawShowsMapAhead(gql: GraphQLClient) {
  const snapshot = showsMapSnapshot(await venuesWithShows(gql));
  if (!snapshot) return;
  const { bounds, pins } = snapshot;
  rememberShowsMap(bounds, pins);
  const errors: unknown[] = [];
  for (const frame of SHOWS_MAP_FRAMES) {
    for (const theme of ['light', 'dark'] as const) {
      try {
        await renderShowsMapImage(bounds, pins, theme, frame);
      } catch (error) {
        errors.push(error);
      }
    }
  }
  if (errors.length > 0) {
    throw new AggregateError(errors, `${errors.length} of the shows map's previews failed`);
  }
}

/**
 * Keeps the shows map's previews drawn, so that a reader doesn't wait seconds for one: draws them
 * now, and again soon after the shows change.
 */
export async function keepShowsMapDrawn(gql: GraphQLClient = createGraphQLClient()) {
  try {
    await drawShowsMapAhead(gql);
  } catch (error) {
    // The next check tries again, and until then so does a reader's request
    logger.warn({ err: error }, 'Could not draw the shows map ahead');
  }
  setTimeout(() => void keepShowsMapDrawn(gql), CHECK_EVERY_MS).unref();
}
