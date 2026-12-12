import { inList, type TableRow } from 'remix/data-table';

import { requireAdmin } from '#/authorization.ts';
import { batchManyBy } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import type { Loaded } from '#/database/tables.ts';
import { audioImages, imageUploadCrops, mediaDetails, mediaUploads } from '#/database/tables.ts';
import env from '#/env.ts';
import mediaAdapter from '#/uploads/adapter.ts';
import { storedFilesOf } from '#/uploads/handler.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseConnection } from './utils/collection.ts';
import { parseInput, removeRows, resolveType, updateRow } from './utils/helpers.ts';
import { updateMediaUploadSchema } from './validations.ts';

type MediaDetails = typeof mediaDetails;

/** An upload, with the relations in `mediaDetails` when its query loaded them */
export type MediaUploadSource = TableRow<typeof mediaUploads> & {
  [TName in keyof MediaDetails]?: Loaded<MediaDetails[TName]>;
};

const loadCrops = batchManyBy('mediaId', (ids: string[]) =>
  db.findMany(imageUploadCrops, { where: inList('mediaId', ids) })
);
const loadAudioImages = batchManyBy('mediaId', (ids: string[]) =>
  db.findMany(audioImages, { where: inList('mediaId', ids) })
);

const adminOriginalName = requireAdmin((media: MediaUploadSource) => media.originalName);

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
    originalName: adminOriginalName,
    crops(media) {
      if (media.crops) return media.crops;
      return loadCrops(media.id);
    },
  },
  AudioUpload: {
    originalName: adminOriginalName,
    images(media) {
      if (media.audioImages) return media.audioImages;
      return loadAudioImages(media.id);
    },
  },
  VideoUpload: {
    originalName: adminOriginalName,
  },
  FileUpload: {
    originalName: adminOriginalName,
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
      return updateRow(() => db.update(mediaUploads, id, data, { with: mediaDetails }));
    },

    async removeMediaUpload(_, { ids }) {
      // The files go too only where the bucket is this environment's to delete from: see env.ts
      if (!env.GCS_DELETE_REMOVED_MEDIA) {
        return removeRows(mediaUploads, ids);
      }
      const rows = ids.length
        ? await db.findMany(mediaUploads, { where: inList('id', ids), with: mediaDetails })
        : [];
      await removeRows(mediaUploads, ids);
      await mediaAdapter().remove(rows.flatMap(storedFilesOf));
      return true;
    },
  },
} satisfies Resolvers;

export default resolvers;
