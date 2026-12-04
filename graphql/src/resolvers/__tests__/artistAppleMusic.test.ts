import { getTableColumns, getTableName } from 'remix/data-table';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '#/database/db';
import {
  appleMusicArtworks,
  appleMusicData,
  appleMusicGenres,
  artistFeaturedMedia,
  artists,
} from '#/database/tables';

import resolvers, { type ArtistSource } from '../Artist';

// The resolvers read through an in-memory SQLite database, which runs their queries
vi.mock('#/database/db', async () => {
  const { createSqliteDatabase } = await import('remix/data-table/sqlite');
  return { default: createSqliteDatabase({ filename: ':memory:' }) };
});
vi.mock('../utils/appleMusicData', () => ({ fillAppleMusic: vi.fn(), saveAppleMusic: vi.fn() }));

const { AppleMusicData, Artist, Query } = resolvers;

const wilco = {
  id: 'data-1',
  artistId: 'artist-1',
  appleId: '5000',
  url: 'https://music.apple.com/us/artist/wilco/5000',
};
const artwork = {
  id: 'artwork-1',
  appleMusicDataId: 'data-1',
  width: 2400,
  height: 2400,
  url: 'https://art.example/wilco/{w}x{h}.jpg',
  bgColor: '101010',
  textColor1: 'f0f0f0',
  textColor2: 'e0e0e0',
  textColor3: 'c0c0c0',
  textColor4: 'b0b0b0',
};
// Saved without artwork or genres, as an artist Apple Music has no picture of is
const low = { id: 'data-2', artistId: 'artist-2', appleId: '6000', url: null };
// Saved with artwork that has none of what artwork can have
const spoon = { id: 'data-4', artistId: 'artist-4', appleId: null, url: null };
const bare = {
  id: 'artwork-4',
  appleMusicDataId: 'data-4',
  width: null,
  height: null,
  url: null,
  bgColor: null,
  textColor1: null,
  textColor2: null,
  textColor3: null,
  textColor4: null,
};

/** The data of an artist loaded without it, as a show's artists are */
const appleMusic = (artistId: string) => Artist.appleMusic({ id: artistId } as ArtistSource);

/** The data of an artist loaded with it, genres and artwork included, as the admin loads one */
async function loadedAppleMusic(artistId: string) {
  const artist: ArtistSource | null = await Query.artist({}, { id: artistId });
  return artist!.appleMusic!;
}

describe("an artist's Apple Music data", () => {
  beforeAll(async () => {
    const tables = [
      artists,
      appleMusicData,
      appleMusicGenres,
      appleMusicArtworks,
      artistFeaturedMedia,
    ];
    for (const table of tables) {
      const columns = Object.keys(getTableColumns(table)).map((name) => `"${name}"`);
      await db.exec(`create table "${getTableName(table)}" (${columns})`);
    }
    // Apple Music has nothing for the third artist
    for (const [id, name] of ['Wilco', 'Low', 'Yo La Tengo', 'Spoon'].entries()) {
      await db.create(artists, { id: `artist-${id + 1}`, name, slug: name.toLowerCase() });
    }
    await db.createMany(appleMusicData, [wilco, low, spoon]);
    await db.createMany(appleMusicArtworks, [artwork, bare]);
    await db.createMany(appleMusicGenres, [
      { id: 'genre-1', appleMusicDataId: 'data-1', name: 'Rock' },
      { id: 'genre-2', appleMusicDataId: 'data-4', name: 'Indie Rock' },
      { id: 'genre-3', appleMusicDataId: 'data-1', name: 'Alternative' },
    ]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('comes with its artwork', async () => {
    await expect(appleMusic('artist-1')).resolves.toEqual({ ...wilco, artwork });
  });

  it('is what loading the artist with its relations answers, but for the genres', async () => {
    const { genreNames, ...withArtwork } = await loadedAppleMusic('artist-1');

    expect(genreNames).toHaveLength(2);
    await expect(appleMusic('artist-1')).resolves.toEqual(withArtwork);
  });

  it('has no artwork when it was saved without any', async () => {
    await expect(appleMusic('artist-2')).resolves.toEqual({ ...low, artwork: null });
  });

  it('keeps artwork that has only its row', async () => {
    await expect(appleMusic('artist-4')).resolves.toEqual({ ...spoon, artwork: bare });
  });

  it('is null for an artist Apple Music has nothing for', async () => {
    await expect(appleMusic('artist-3')).resolves.toBeNull();
  });

  it("takes one query for a show's artists, and none for their genres", async () => {
    const query = vi.spyOn(db, 'query');
    const findMany = vi.spyOn(db, 'findMany');

    const lineup = await Promise.all(['artist-1', 'artist-2', 'artist-3'].map(appleMusic));

    expect(lineup.map((data) => data?.id)).toEqual(['data-1', 'data-2', undefined]);
    expect(query).toHaveBeenCalledExactlyOnceWith(appleMusicData);
    expect(findMany).not.toHaveBeenCalled();
  });

  describe('its genres', () => {
    it('load when a query asks for them, in one query for the data of a tick', async () => {
      const lineup = await Promise.all(['artist-1', 'artist-2', 'artist-4'].map(appleMusic));
      const findMany = vi.spyOn(db, 'findMany');

      const genres = await Promise.all(lineup.map((data) => AppleMusicData.genreNames(data!)));

      expect(genres).toEqual([['Rock', 'Alternative'], [], ['Indie Rock']]);
      expect(findMany).toHaveBeenCalledTimes(1);
    });

    it('are not asked for again when they were loaded with the data', async () => {
      const data = await loadedAppleMusic('artist-1');
      const findMany = vi.spyOn(db, 'findMany');

      await expect(AppleMusicData.genreNames(data)).resolves.toEqual(['Rock', 'Alternative']);
      expect(findMany).not.toHaveBeenCalled();
    });
  });
});
