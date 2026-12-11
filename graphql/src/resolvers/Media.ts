import { inList, type TableRow } from 'remix/data-table';

import { batchBy } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  audioAlbumArtists,
  audioArtists,
  audioGenres,
  audioImages,
  imageUploadCrops,
  mediaDetails,
  mediaUploads,
} from '#/database/tables.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseConnection } from './utils/collection.ts';
import { parseInput, removeRows, resolveType } from './utils/helpers.ts';
import { updateMediaUploadSchema } from './validations.ts';

type MediaDetails = typeof mediaDetails;

/** An upload, with the relations in `mediaDetails` when its query loaded them */
export type MediaUploadSource = TableRow<typeof mediaUploads> & {
  [TName in keyof MediaDetails]?: Loaded<MediaDetails[TName]>;
};

// Audio tags load only when a query asks for them: one batched query per tick for each table
function batchAudioTag(table: typeof audioArtists | typeof audioAlbumArtists | typeof audioGenres) {
  return batchBy('mediaId', async (ids: string[]) => {
    const rows = await db.findMany(table, { where: inList('mediaId', ids) });
    const byMedia = Map.groupBy(rows, (row) => row.mediaId);
    return ids.map((mediaId) => ({
      mediaId,
      names: (byMedia.get(mediaId) ?? []).map((row) => row.name),
    }));
  });
}

const loadAudioArtists = batchAudioTag(audioArtists);
const loadAudioAlbumArtists = batchAudioTag(audioAlbumArtists);
const loadAudioGenres = batchAudioTag(audioGenres);

const resolvers = {
  MediaUpload: {
    __resolveType: resolveType(
      {
        image: 'ImageUpload',
        audio: 'AudioUpload',
        video: 'VideoUpload',
      },
      'FileUpload'
    ),
  },
  ImageUpload: {
    crops(media) {
      if (media.crops) return media.crops;
      return db.findMany(imageUploadCrops, { where: { mediaId: media.id } });
    },
  },
  AudioUpload: {
    async artist(media) {
      return (await loadAudioArtists(media.id))?.names ?? [];
    },
    async albumArtist(media) {
      return (await loadAudioAlbumArtists(media.id))?.names ?? [];
    },
    async genre(media) {
      return (await loadAudioGenres(media.id))?.names ?? [];
    },
    images(media) {
      if (media.audioImages) return media.audioImages;
      return db.findMany(audioImages, { where: { mediaId: media.id } });
    },
  },
  MediaUploadConnection: {
    async types() {
      const results = await db
        .query(mediaUploads)
        .select('type')
        .distinct()
        .orderBy('type', 'asc')
        .all();
      return results.map((r) => r.type);
    },
    async mimeTypes() {
      const results = await db
        .query(mediaUploads)
        .select('mimeType')
        .distinct()
        .orderBy('mimeType', 'asc')
        .all();
      return results.map((r) => r.mimeType);
    },
  },
  Query: {
    async uploads(_, args) {
      const { type, mimeType, search, ...connectionArgs } = args;
      let query = db.query(mediaUploads);
      if (type) query = query.where({ type });
      if (mimeType) query = query.where({ mimeType });
      if (search) {
        query = query.where(anyContaining(search, ['title', 'originalName']));
      }
      return parseConnection(
        query,
        query.with(mediaDetails).orderBy('createdAt', 'desc').orderBy('id', 'desc'),
        connectionArgs
      );
    },
    media(_, { id }) {
      if (!id) return null;
      return db.find(mediaUploads, id, { with: mediaDetails });
    },
  },
  Mutation: {
    async updateMediaUpload(_, { id, input }) {
      const data = parseInput(updateMediaUploadSchema, input);
      return db.update(mediaUploads, id, data, { with: mediaDetails });
    },

    async removeMediaUpload(_, { ids }) {
      return removeRows(mediaUploads, ids);
    },
  },
} satisfies Resolvers;

export default resolvers;
