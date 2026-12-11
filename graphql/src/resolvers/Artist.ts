import { eq, inList, type TableRow } from 'remix/data-table';

import { requireAdmin } from '#/authorization.ts';
import { batchBy, batchManyBy } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  appleMusicArtworks,
  appleMusicData,
  artistAppleMusic,
  artistFeaturedMedia,
  artistFeaturedMediaUpload,
  artistMedia,
  artists,
  newId,
} from '#/database/tables.ts';
import type { Resolvers } from '#types/graphql.ts';

import { fillAppleMusic, saveAppleMusic } from './utils/appleMusicData.ts';
import { parseConnection } from './utils/collection.ts';
import {
  addList,
  parseInput,
  removeRows,
  replaceList,
  resolveJoin,
  updateRow,
} from './utils/helpers.ts';
import { createArtistSchema, updateArtistSchema } from './validations.ts';

type Artist = TableRow<typeof artists>;

const artistIncludes = { appleMusic: artistAppleMusic, featuredMedia: artistMedia };

/** An artist, with the relations in `artistIncludes` when its query loaded them */
export type ArtistSource = Artist & {
  appleMusic?: Loaded<typeof artistAppleMusic>;
  featuredMedia?: Loaded<typeof artistMedia>;
};

/** An artist's Apple Music data, with its artwork */
export type AppleMusicDataSource = TableRow<typeof appleMusicData> & {
  artwork: TableRow<typeof appleMusicArtworks> | null;
};

const findArtist = (id: string) => db.find(artists, id, { with: artistIncludes });

// The artists loaded without their Apple Music data, such as a show's, look it up together: one
// query for a tick's artists. The query joins the artwork, which every page asks for with the
// data. Loaded as the data's relations, the genres and then the artwork each took a query more,
// one after the other.
const loadAppleMusic = batchBy('artistId', async (artistIds: string[]) => {
  const rows = await db
    .query(appleMusicData)
    .leftJoin(appleMusicArtworks, eq(appleMusicArtworks.appleMusicDataId, appleMusicData.id))
    .where(inList(appleMusicData.artistId, artistIds))
    // Both tables have an `id` and a `url`, so the artwork's are named apart
    .select({
      id: appleMusicData.id,
      artistId: appleMusicData.artistId,
      appleId: appleMusicData.appleId,
      url: appleMusicData.url,
      artworkId: appleMusicArtworks.id,
      artworkUrl: appleMusicArtworks.url,
      width: appleMusicArtworks.width,
      height: appleMusicArtworks.height,
      bgColor: appleMusicArtworks.bgColor,
      textColor1: appleMusicArtworks.textColor1,
      textColor2: appleMusicArtworks.textColor2,
    })
    .all();
  return rows.map(
    ({ id, artistId, appleId, url, artworkId, artworkUrl, ...artwork }): AppleMusicDataSource => ({
      id,
      artistId,
      appleId,
      url,
      // Data saved without artwork joins no row, and every column of the artwork comes back null
      artwork: artworkId
        ? { ...artwork, id: artworkId, appleMusicDataId: id, url: artworkUrl }
        : null,
    })
  );
});

const loadArtistMedia = batchManyBy('artistId', (ids: string[]) =>
  db.findMany(artistFeaturedMedia, {
    where: inList('artistId', ids),
    orderBy: ['position', 'asc'],
    with: { media: artistFeaturedMediaUpload },
  })
);

/**
 * A saved artist, with Apple Music's data looked up when the artist had none. Saving an artist
 * again is how to look once more for one Apple Music didn't have.
 */
async function withAppleMusic<TArtist extends ArtistSource>(artist: TArtist) {
  if (artist.appleMusic || !(await fillAppleMusic([artist.id]))) {
    return artist;
  }
  return (await findArtist(artist.id)) ?? artist;
}

const resolvers = {
  Artist: {
    appleMusic(artist) {
      if (artist.appleMusic !== undefined) return artist.appleMusic;
      return loadAppleMusic(artist.id);
    },
    excludeFromSearch: requireAdmin((artist) => artist.excludeFromSearch),
    featuredMedia(artist) {
      return resolveJoin(artist.featuredMedia, 'media', () => loadArtistMedia(artist.id));
    },
  },
  AppleMusicData: {
    id(data) {
      return data.appleId;
    },
  },
  Query: {
    async artists(_, args) {
      const { search, filtered, ...connectionArgs } = args;
      let query = db.query(artists);
      if (search) {
        query = query.where(anyContaining(search, ['name', 'slug']));
      }
      if (filtered) {
        query = query.where({ excludeFromSearch: false });
      }
      return parseConnection(
        query,
        query.with(artistIncludes).orderBy('name', 'asc').orderBy('id', 'asc'),
        connectionArgs
      );
    },

    async artist(_, { id, slug }) {
      if (id) {
        return findArtist(id);
      }
      if (slug) {
        // A page asks by slug, and for less than an artist has: the public pages don't show its
        // media. `appleMusic` and `featuredMedia` each load when a query asks for them, where
        // loading both here ran one query after another.
        return db.findOne(artists, { where: { slug } });
      }
      return null;
    },
  },
  Mutation: {
    async createArtist(_, { input }) {
      const { featuredMedia, ...data } = parseInput(createArtistSchema, input);
      const id = newId();
      await db.transaction(async (tx) => {
        const slug = await uniqueSlug(tx, artists, data.name);
        await tx.create(artists, { ...data, id, slug });
        await addList(tx, artistFeaturedMedia, { artistId: id }, 'mediaId', featuredMedia ?? []);
      });
      const artist = await findArtist(id);
      return artist && withAppleMusic(artist);
    },

    async updateArtist(_, { id, input }) {
      const { featuredMedia, appleMusic, ...data } = parseInput(updateArtistSchema, input);
      // All of it is saved, or none of it, so a list that can't be saved isn't left emptied
      const artist = await updateRow(() =>
        db.transaction(async (tx) => {
          if (featuredMedia !== undefined) {
            await replaceList(
              tx,
              artistFeaturedMedia,
              { artistId: id },
              'mediaId',
              featuredMedia ?? []
            );
          }
          if (appleMusic) {
            await saveAppleMusic(id, appleMusic, tx);
          }
          return tx.update(artists, id, data, { with: artistIncludes });
        })
      );
      return withAppleMusic(artist);
    },

    async removeArtist(_, { ids }) {
      return removeRows(artists, ids);
    },
  },
} satisfies Resolvers;

export default resolvers;
