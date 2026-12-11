import { inList } from 'remix/data-table';

import { artworkUrl, getAlbums, searchAlbums } from '#/appleMusic.ts';
import db from '#/database/db.ts';
import { mediaDetails, mediaUploads } from '#/database/tables.ts';
import { uploadFromUrl } from '#/uploads/index.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseInput } from './utils/helpers.ts';
import { addAlbumCoversSchema } from './validations.ts';

const resolvers = {
  AppleMusicAlbum: {
    cover({ artwork }, { size }) {
      return artworkUrl(artwork, size, size);
    },
  },
  Query: {
    async appleMusicAlbums(_, { term }) {
      try {
        return { albums: await searchAlbums(term), error: null };
      } catch (error) {
        return { albums: [], error: (error as Error).message };
      }
    },
  },
  Mutation: {
    // The albums are looked up again, so the server only downloads Apple's own artwork
    async addAlbumCovers(_, { ids }) {
      const albums = await getAlbums(parseInput(addAlbumCoversSchema, ids));
      const mediaIds: string[] = [];
      // One at a time: a full-size cover can be several megabytes
      for (const { name, artistName, artwork } of albums) {
        mediaIds.push(
          await uploadFromUrl(
            artworkUrl(artwork, artwork.width, artwork.height),
            `${artistName} - ${name}`,
            { title: `${artistName} – ${name}`, altText: `Cover of ${name} by ${artistName}` }
          )
        );
      }
      return db.findMany(mediaUploads, {
        where: inList('id', mediaIds),
        with: { crops: mediaDetails.crops },
      });
    },
  },
} satisfies Resolvers;

export default resolvers;
