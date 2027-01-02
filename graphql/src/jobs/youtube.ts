import { sql, type Database } from 'remix/data-table';
import { z } from 'zod';

import db from '#/database/db.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import { newId, videos, videoThumbnailRows, videoThumbnails } from '#/database/tables.ts';
import { videoForUpdate } from '#/database/videos.ts';
import env from '#/env.ts';
import logger from '#/logger.ts';
import { isoInstant } from '#/time.ts';

const API = 'https://www.googleapis.com/youtube/v3';
const PER_PAGE = 50;
// The largest player YouTube describes, whose sides give a video's shape as exactly as it says it
const LARGEST_PLAYER = '8192';
const CHANNEL_ID = 'UCwQRSPBN5eGmO1nYE40t1hw';

const API_KEY = env.YOUTUBE_API_KEY ?? '';

const playlistSchema = z.object({
  id: z.string(),
  snippet: z.object({ title: z.string() }),
});

const playlistItemSchema = z.object({
  snippet: z.object({
    title: z.string(),
    position: z.number(),
    thumbnails: z
      .record(
        z.string(),
        z.object({ url: z.string(), width: z.number().optional(), height: z.number().optional() })
      )
      .optional(),
  }),
  // A private or deleted video has no publish date
  contentDetails: z.object({
    videoId: z.string(),
    videoPublishedAt: isoInstant.optional(),
  }),
});

// A video's player, whose size is left out while YouTube doesn't know the video's shape
const playerSchema = z.object({
  id: z.string(),
  player: z.object({
    embedWidth: z.coerce.number().optional(),
    embedHeight: z.coerce.number().optional(),
  }),
});

type PlaylistItem = z.infer<typeof playlistItemSchema>;
type PublishedItem = PlaylistItem & { contentDetails: { videoPublishedAt: string } };

/**
 * Every item of one of the API's lists. An answer that isn't a page of the list is an error: part
 * of a playlist would make the rest of its videos look removed.
 */
async function fetchAll<T>(
  resource: string,
  params: Record<string, string>,
  itemSchema: z.ZodType<T>,
  signal?: AbortSignal
): Promise<T[]> {
  const pageSchema = z.object({
    items: z.array(itemSchema),
    nextPageToken: z.string().optional(),
  });
  const items: T[] = [];
  let pageToken: string | undefined;

  do {
    const url = new URL(`${API}/${resource}`);
    url.search = new URLSearchParams({
      ...params,
      key: API_KEY,
      ...(pageToken && { pageToken }),
    }).toString();
    const timeout = AbortSignal.timeout(20_000);
    const response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!response.ok) {
      throw new Error(`YouTube returned HTTP ${response.status} for ${resource}.`);
    }
    const page = pageSchema.parse(await response.json());
    items.push(...page.items);
    pageToken = page.nextPageToken;
  } while (pageToken && !signal?.aborted);

  return items;
}

const isPublished = (item: PlaylistItem): item is PublishedItem =>
  item.snippet.title !== 'Private video' && Boolean(item.contentDetails.videoPublishedAt);

type Thumbnail = { url: string; width: number; height: number };

type VideoDetails = {
  dataId: string;
  dataType: string;
  dataPlaylistId: string;
  year: number;
  publishedISO: string;
  publishedAt: Date;
  title: string;
  position: number;
  aspectRatio: number | null;
};

/** A saved video, as the import compares it with what YouTube lists */
type KnownVideo = VideoDetails & { id: string; slug: string; thumbnails: Thumbnail[] };

/** Every saved video with its thumbnails, by its YouTube ID */
async function knownVideos(): Promise<Map<string, KnownVideo>> {
  const rows = await db.query(videos).with({ thumbnails: videoThumbnailRows }).all();
  return new Map(rows.map((row) => [row.dataId, row]));
}

/** Whether YouTube lists any of a video's details differently from how they're saved */
const detailsChanged = (saved: VideoDetails, listed: VideoDetails) =>
  new Date(saved.publishedAt).getTime() !== new Date(listed.publishedAt).getTime() ||
  (
    [
      'dataId',
      'dataType',
      'dataPlaylistId',
      'year',
      'publishedISO',
      'title',
      'position',
      'aspectRatio',
    ] as const
  ).some((key) => saved[key] !== listed[key]);

const thumbnailKeys = (thumbnails: Thumbnail[]) =>
  thumbnails
    .map(({ url, width, height }) => `${width}x${height} ${url}`)
    .sort()
    .join('\n');

/** A slow playlist response mustn't undo an edit, a deletion or a newer import. */
async function unchanged(tx: Database, before: KnownVideo) {
  const current = await videoForUpdate(tx, before.id);
  return (
    current !== null &&
    current.slug === before.slug &&
    !detailsChanged(current, before) &&
    thumbnailKeys(current.thumbnails) === thumbnailKeys(before.thumbnails)
  );
}

/**
 * Each of these videos' width over its height, by its YouTube ID. A playlist doesn't say, but a
 * video's player has the video's shape. A video whose shape YouTube doesn't know is left out, and
 * so are the rest when it can't be asked: they're asked about again next time.
 */
async function loadShapes(ids: string[], signal?: AbortSignal) {
  const shapes = new Map<string, number>();
  try {
    for (let start = 0; start < ids.length; start += PER_PAGE) {
      if (signal?.aborted) break;
      const players = await fetchAll(
        'videos',
        {
          part: 'player',
          id: ids.slice(start, start + PER_PAGE).join(','),
          maxHeight: LARGEST_PLAYER,
          maxWidth: LARGEST_PLAYER,
        },
        playerSchema,
        signal
      );
      for (const { id, player } of players) {
        const { embedWidth = 0, embedHeight = 0 } = player;
        if (embedWidth > 0 && embedHeight > 0) shapes.set(id, embedWidth / embedHeight);
      }
    }
  } catch (error) {
    if (!signal?.aborted) {
      logger.warn({ err: error }, "Could not load videos' shapes from YouTube");
    }
  }
  return shapes;
}

/**
 * Saves a video from a playlist, and answers whether it's new. Only what changed is written: the
 * import runs every few hours, and most of the time YouTube lists every video as it did before.
 */
async function saveVideo(
  { contentDetails, snippet }: PublishedItem,
  year: number,
  playlistId: string,
  known: Map<string, KnownVideo>,
  /** Its width over its height, when YouTube was asked and knew */
  aspectRatio?: number
) {
  const thumbnails = Object.values(snippet.thumbnails ?? {}).flatMap(({ url, width, height }) =>
    width && height ? [{ url, width, height }] : []
  );

  const existing = known.get(contentDetails.videoId);
  const data: VideoDetails = {
    dataId: contentDetails.videoId,
    dataType: 'youtube',
    dataPlaylistId: playlistId,
    year,
    publishedISO: contentDetails.videoPublishedAt,
    publishedAt: new Date(contentDetails.videoPublishedAt),
    title: snippet.title,
    position: snippet.position,
    aspectRatio: aspectRatio ?? existing?.aspectRatio ?? null,
  };

  const changed = !existing || detailsChanged(existing, data);
  const newThumbnails =
    !existing || thumbnailKeys(existing.thumbnails) !== thumbnailKeys(thumbnails);
  if (!changed && !newThumbnails) {
    return false;
  }

  return db.transaction(async (tx) => {
    let videoId: string;
    let added = false;
    if (existing) {
      if (!(await unchanged(tx, existing))) return false;
      videoId = existing.id;
      if (changed) await tx.update(videos, videoId, data);
    } else {
      // No row to lock yet. Imports take turns choosing a slug, even for different YouTube IDs
      // with the same title.
      if (tx.dialect === 'postgres') {
        await tx.exec(sql`select pg_advisory_xact_lock(hashtext('youtube-video'), 0)`);
      }
      const inserted = await tx.findOne(videos, { where: { dataId: data.dataId } });
      if (inserted) {
        // Keep the other writer's details and pictures. Only fill in missing thumbnails.
        const current = await videoForUpdate(tx, inserted.id);
        if (current?.dataId !== data.dataId || current.thumbnails.length) return false;
        videoId = current.id;
      } else {
        videoId = newId();
        await tx.create(videos, {
          ...data,
          id: videoId,
          slug: await uniqueSlug(tx, videos, snippet.title),
        });
        added = true;
      }
    }

    if (newThumbnails) {
      await tx.deleteMany(videoThumbnails, { where: { videoId } });
      if (thumbnails.length) {
        await tx.createMany(
          videoThumbnails,
          thumbnails.map((thumbnail) => ({ ...thumbnail, id: newId(), videoId }))
        );
      }
    }
    return added;
  });
}

async function loadPlaylist(year: number, playlistId: string, signal?: AbortSignal) {
  try {
    return await fetchAll(
      'playlistItems',
      { part: 'snippet,contentDetails', playlistId, maxResults: String(PER_PAGE) },
      playlistItemSchema,
      signal
    );
  } catch (error) {
    if (!signal?.aborted) {
      logger.warn({ err: error, playlistId, year }, 'Could not load a YouTube playlist');
    }
  }
}

/** What an import did */
export interface VideoImport {
  added: number;
  removed: number;
  /**
   * Whether it finished: it read every playlist, and the server wasn't stopping. What it couldn't
   * read is as it was.
   */
  complete: boolean;
}

/** Imports the videos in the channel's playlists that are named for a year, like "2025". */
export default async (signal?: AbortSignal): Promise<VideoImport> => {
  if (!API_KEY) {
    logger.info('Skipping the YouTube import: YOUTUBE_API_KEY is not set');
    return { added: 0, removed: 0, complete: false };
  }
  if (signal?.aborted) return { added: 0, removed: 0, complete: false };

  let playlists: z.infer<typeof playlistSchema>[];
  try {
    playlists = await fetchAll(
      'playlists',
      { part: 'snippet', channelId: CHANNEL_ID, maxResults: String(PER_PAGE) },
      playlistSchema,
      signal
    );
  } catch (error) {
    if (!signal?.aborted) {
      logger.warn({ err: error }, "Could not list the YouTube channel's playlists");
    }
    return { added: 0, removed: 0, complete: false };
  }
  if (signal?.aborted) return { added: 0, removed: 0, complete: false };

  const yearly = playlists.filter((playlist) => /^\d{4}$/.test(playlist.snippet.title));
  if (!yearly.length) return { added: 0, removed: 0, complete: true };
  // Read once, rather than a video at a time: there are hundreds
  const known = await knownVideos();
  const yearlyIds = new Set(yearly.map(({ id }) => id));

  const listed = new Set<string>();
  const published = new Map<string, { item: PublishedItem; year: number; playlistId: string }>();
  let complete = true;
  for (const playlist of yearly) {
    if (signal?.aborted) return { added: 0, removed: 0, complete: false };
    const year = Number(playlist.snippet.title);
    const items = await loadPlaylist(year, playlist.id, signal);
    if (!items || signal?.aborted) {
      complete = false;
      if (signal?.aborted) return { added: 0, removed: 0, complete: false };
      continue;
    }
    for (const item of items) {
      const id = item.contentDetails.videoId;
      listed.add(id); // Private videos still belong to the playlist.
      if (isPublished(item)) published.set(id, { item, year, playlistId: playlist.id });
    }
  }

  // A video keeps the shape it was uploaded in, so YouTube is asked only about the ones without
  // one saved: every video the first time, and the new ones after that.
  const shapes = await loadShapes(
    [...published.keys()].filter((id) => typeof known.get(id)?.aspectRatio !== 'number'),
    signal
  );

  // Only the last published occurrence determines a shared video's saved details.
  // Save one at a time so new videos with the same title get distinct slugs.
  let added = 0;
  for (const [id, { item, year, playlistId }] of published) {
    if (signal?.aborted) return { added, removed: 0, complete: false };
    if (await saveVideo(item, year, playlistId, known, shapes.get(id))) added++;
  }
  if (added) logger.info({ added }, 'Added videos from YouTube playlists');

  // A video missing from one year may have moved to another. Removing it before seeing the
  // destination loses its ID, which posts use for embeds, and its slug.
  if (!complete || signal?.aborted) return { added, removed: 0, complete: false };
  let removed = 0;
  for (const video of known.values()) {
    if (!yearlyIds.has(video.dataPlaylistId) || listed.has(video.dataId)) continue;
    if (signal?.aborted) return { added, removed, complete: false };
    removed += await db.transaction(async (tx) => {
      if (!(await unchanged(tx, video))) return 0;
      const { affectedRows } = await tx.deleteMany(videos, { where: { id: video.id } });
      return affectedRows;
    });
  }
  if (removed) logger.info({ removed }, 'Removed videos from YouTube playlists');
  return { added, removed, complete };
};
