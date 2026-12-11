import type { TableRow } from 'remix/data-table';

import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import type { Loaded } from '#/database/tables.ts';
import { mediaUploads, newId, podcastMedia, podcasts } from '#/database/tables.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseConnection } from './utils/collection.ts';
import { parseInput, removeRows, timestampResolver, updateRow } from './utils/helpers.ts';
import { podcastSchema } from './validations.ts';

type PodcastMedia = typeof podcastMedia;

/** A podcast, with its audio and image when its query loaded them */
export type PodcastSource = TableRow<typeof podcasts> & {
  [TName in keyof PodcastMedia]?: Loaded<PodcastMedia[TName]>;
};

const resolvers = {
  Podcast: {
    audio(podcast) {
      if (podcast.audio !== undefined) return podcast.audio;
      if (!podcast.audioId) return null;
      return db.find(mediaUploads, podcast.audioId);
    },
    image(podcast) {
      if (podcast.image !== undefined) return podcast.image;
      if (!podcast.imageId) return null;
      return db.find(mediaUploads, podcast.imageId);
    },
    // When the episode was added. Editing one doesn't publish it again.
    date: timestampResolver('createdAt'),
  },
  Query: {
    async podcasts(_, args) {
      const { search, ...connectionArgs } = args;
      let query = db.query(podcasts);
      if (search) {
        query = query.where(anyContaining(search, ['title', 'description']));
      }
      // The newest episode first
      return parseConnection(
        query,
        query.with(podcastMedia).orderBy('createdAt', 'desc').orderBy('id', 'desc'),
        connectionArgs
      );
    },

    async podcast(_, { id }) {
      if (!id) return null;
      return db.find(podcasts, id, { with: podcastMedia });
    },
  },
  Mutation: {
    async createPodcast(_, { input }) {
      const { audio, image, ...data } = parseInput(podcastSchema, input);
      const id = newId();
      await db.create(podcasts, {
        ...data,
        id,
        audioId: audio ?? undefined,
        imageId: image ?? undefined,
      });
      return db.find(podcasts, id, { with: podcastMedia });
    },

    async updatePodcast(_, { id, input }) {
      const { audio, image, ...data } = parseInput(podcastSchema, input);
      return updateRow(() =>
        db.update(podcasts, id, { ...data, audioId: audio, imageId: image }, { with: podcastMedia })
      );
    },

    async removePodcast(_, { ids }) {
      return removeRows(podcasts, ids);
    },
  },
} satisfies Resolvers;

export default resolvers;
