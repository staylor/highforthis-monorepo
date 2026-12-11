import { eq, ilike, inList, or, type TableRow } from 'remix/data-table';

import { batchBy } from '#/database/batch';
import db from '#/database/db';
import { containing } from '#/database/search';
import type { Loaded } from '#/database/tables';
import {
  appleMusicArtworks,
  appleMusicData,
  appleMusicGenres,
  artistAppleMusic,
  artistFeaturedMedia,
  artistFeaturedMediaUpload,
  artistMedia,
  artists,
  newId,
} from '#/database/tables';
import { getUniqueSlug, slugsIn } from '#/models/utils';
import type { Resolvers } from '#types/graphql';

import { fillAppleMusic, saveAppleMusic } from './utils/appleMusicData';
import { parseConnection } from './utils/collection';
import { parseInput, removeRows, resolveJoin, unique } from './utils/helpers';
import { createArtistSchema, updateArtistSchema } from './validations';

type Artist = TableRow<typeof artists>;

const artistIncludes = { appleMusic: artistAppleMusic, featuredMedia: artistMedia };

/** An artist, with the relations in `artistIncludes` when its query loaded them */
export type ArtistSource = Artist & {
  appleMusic?: Loaded<typeof artistAppleMusic>;
  featuredMedia?: Loaded<typeof artistMedia>;
};

/** An artist's Apple Music data with its artwork, and with its genres when its query loaded them */
export type AppleMusicDataSource = TableRow<typeof appleMusicData> & {
  artwork: TableRow<typeof appleMusicArtworks> | null;
  genreNames?: TableRow<typeof appleMusicGenres>[];
};

const findArtist = (id: string) => db.find(artists, id, { with: artistIncludes });

// The artists loaded without their Apple Music data, such as a show's, look it up together: one
// query for a tick's artists, as Prisma batched their findUnique calls. The query joins the
// artwork, which every page asks for with the data. Loaded as the data's relations, the genres and
// then the artwork each took a query more, one after the other.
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
      textColor3: appleMusicArtworks.textColor3,
      textColor4: appleMusicArtworks.textColor4,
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

// The genres load when a query asks for them, which no page does: one query for a tick's data,
// answered as a list of genres for each
const loadGenres = batchBy('appleMusicDataId', async (ids: string[]) => {
  const rows = await db.findMany(appleMusicGenres, { where: inList('appleMusicDataId', ids) });
  const byData = Map.groupBy(rows, (genre) => genre.appleMusicDataId);
  return Array.from(byData, ([appleMusicDataId, genres]) => ({ appleMusicDataId, genres }));
});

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
    featuredMedia(artist) {
      return resolveJoin(artist.featuredMedia, 'media', () =>
        db.findMany(artistFeaturedMedia, {
          where: { artistId: artist.id },
          orderBy: ['position', 'asc'],
          with: { media: artistFeaturedMediaUpload },
        })
      );
    },
  },
  AppleMusicData: {
    id(data) {
      return data.appleId;
    },
    async genreNames(data) {
      const genres = data.genreNames ?? (await loadGenres(data.id))?.genres ?? [];
      return genres.map((genre) => genre.name);
    },
  },
  Query: {
    async artists(_, args) {
      const { search, filtered, ...connectionArgs } = args;
      let query = db.query(artists);
      if (search) {
        const pattern = containing(search);
        query = query.where(or(ilike('name', pattern), ilike('slug', pattern)));
      }
      if (filtered) {
        query = query.where({ excludeFromSearch: false });
      }
      return parseConnection(
        {
          count: () => query.count(),
          findMany: ({ skip, take }) =>
            query
              .with(artistIncludes)
              .orderBy('name', 'asc')
              .orderBy('id', 'asc')
              .offset(skip)
              .limit(take)
              .all(),
        },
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
      const media = unique(featuredMedia ?? []);
      const slug = await getUniqueSlug(slugsIn(db, artists), data.name);
      const id = newId();
      await db.transaction(async (tx) => {
        await tx.create(artists, { ...data, id, slug });
        if (media.length) {
          await tx.createMany(
            artistFeaturedMedia,
            media.map((mediaId, position) => ({ artistId: id, mediaId, position }))
          );
        }
      });
      const artist = await findArtist(id);
      return artist && withAppleMusic(artist);
    },

    async updateArtist(_, { id, input }) {
      const { featuredMedia, appleMusic, ...data } = parseInput(updateArtistSchema, input);
      // All of it is saved, or none of it, so a list that can't be saved isn't left emptied
      const artist = await db.transaction(async (tx) => {
        if (featuredMedia !== undefined) {
          const media = unique(featuredMedia ?? []);
          await tx.deleteMany(artistFeaturedMedia, { where: { artistId: id } });
          if (media.length) {
            await tx.createMany(
              artistFeaturedMedia,
              media.map((mediaId, position) => ({ artistId: id, mediaId, position }))
            );
          }
        }
        if (appleMusic) {
          await saveAppleMusic(id, appleMusic, tx);
        }
        return tx.update(artists, id, data, { with: artistIncludes });
      });
      return withAppleMusic(artist);
    },

    async removeArtist(_, { ids }) {
      return removeRows(artists, ids);
    },
  },
} satisfies Resolvers;

export default resolvers;
