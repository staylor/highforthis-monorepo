import { inList, ne, type TableRow } from 'remix/data-table';

import { batchManyBy } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import type { Loaded } from '#/database/tables.ts';
import { newId, videos, videoThumbnailRows, videoThumbnails } from '#/database/tables.ts';
import { posterPath } from '#/jobs/video-posters.ts';
import { importVideos, refreshVideoPosters } from '#/jobs/videos.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseConnection } from './utils/collection.ts';
import { badInput, parseInput, removeRows, timestampResolver, updateRow } from './utils/helpers.ts';
import { createVideoSchema, updateVideoSchema } from './validations.ts';

const videoIncludes = { thumbnails: videoThumbnailRows };

const loadThumbnails = batchManyBy('videoId', (ids: string[]) =>
  db.findMany(videoThumbnails, { where: inList('videoId', ids) })
);

/** A video, with its thumbnails when its query loaded them */
export type VideoSource = TableRow<typeof videos> & {
  thumbnails?: Loaded<typeof videoThumbnailRows>;
};

function publication(publishedAt?: number, publishedISO?: string | null) {
  if (publishedISO) {
    const millis = Date.parse(publishedISO);
    if (publishedAt !== undefined && publishedAt !== millis) {
      throw badInput('publishedAt and publishedISO must identify the same instant');
    }
    return { publishedAt: new Date(millis), publishedISO };
  }
  if (publishedAt === undefined) return {};
  const instant = new Date(publishedAt);
  return { publishedAt: instant, publishedISO: instant.toISOString() };
}

const resolvers = {
  Video: {
    publishedAt: timestampResolver('publishedAt'),
    updatedAt: timestampResolver('updatedAt'),
    posterPath,
    thumbnails(video) {
      if (video.thumbnails) return video.thumbnails;
      return loadThumbnails(video.id);
    },
  },
  VideoConnection: {
    async years() {
      const results = await db
        .query(videos)
        .where(ne('year', 0))
        .select('year')
        .distinct()
        .orderBy('year', 'desc')
        .all();
      return results.map((r) => r.year);
    },
  },
  Query: {
    async videos(_, args) {
      const { year, search, ...connectionArgs } = args;
      let query = db.query(videos);
      if (year) query = query.where({ year });
      if (search) {
        query = query.where(anyContaining(search, ['title', 'slug']));
      }
      return parseConnection(
        query,
        query
          .with(videoIncludes)
          .orderBy('year', 'desc')
          // Not by position: some years' playlists have their newest video first, others last
          .orderBy('publishedAt', 'desc')
          .orderBy('id', 'desc'),
        connectionArgs
      );
    },

    video(_, { id, slug }) {
      if (id) {
        return db.find(videos, id, { with: videoIncludes });
      }
      if (slug) {
        return db.findOne(videos, { where: { slug }, with: videoIncludes });
      }
      return null;
    },
  },
  Mutation: {
    async createVideo(_, { input }) {
      const { publishedAt, publishedISO, ...rest } = parseInput(createVideoSchema, input);
      const id = newId();
      await db.transaction(async (tx) => {
        const slug = rest.slug || (await uniqueSlug(tx, videos, rest.title));
        await tx.create(videos, { ...rest, id, slug, ...publication(publishedAt, publishedISO) });
      });
      return db.find(videos, id, { with: videoIncludes });
    },

    async updateVideo(_, { id, input }) {
      const { dataId, publishedAt, publishedISO, ...rest } = parseInput(updateVideoSchema, input);
      const changes = { ...rest, ...publication(publishedAt, publishedISO) };
      const options = { with: videoIncludes };
      if (dataId === undefined) return updateRow(() => db.update(videos, id, changes, options));

      return updateRow(() =>
        db.transaction(async (tx) => {
          // This write locks the row, so the comparison and replacement use the same YouTube ID.
          const saved = await tx.update(videos, id, changes, options);
          if (saved.dataId === dataId) return saved;
          return tx.update(videos, id, { dataId, aspectRatio: null }, options);
        })
      );
    },

    async removeVideo(_, { ids }) {
      return removeRows(videos, ids);
    },

    async importVideos() {
      const result = await importVideos();
      refreshVideoPosters();
      return result;
    },
  },
} satisfies Resolvers;

export default resolvers;
