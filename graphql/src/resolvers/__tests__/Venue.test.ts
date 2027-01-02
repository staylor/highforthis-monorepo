import { getTableColumns, getTableName, type TableRow } from 'remix/data-table';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db from '#/database/db.ts';
import { mediaUploads, shows, venueFeaturedMedia, venues } from '#/database/tables.ts';
import { refreshShowsMap } from '#/jobs/shows-map.ts';
import { prepareVenueMaps } from '#/jobs/venue-maps.ts';

import resolvers from '../Venue.ts';

type Venue = TableRow<typeof venues>;

// Run the conditional writes against a database so a late lookup has to match the saved row.
vi.mock('#/database/db.ts', async () => {
  const { createSqliteDatabase } = await import('remix/data-table/sqlite');
  return { default: createSqliteDatabase({ filename: ':memory:' }) };
});
const geocodePlace = vi.hoisted(() => vi.fn());
vi.mock('#/geocode.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/geocode.ts')>()),
  geocodePlace,
}));
vi.mock('#/jobs/shows-map.ts', () => ({ refreshShowsMap: vi.fn() }));
vi.mock('#/jobs/venue-maps.ts', () => ({ prepareVenueMaps: vi.fn(), mapPreviewPath: vi.fn() }));

function venue(fields: Partial<Venue>) {
  return {
    id: 'venue-1',
    name: 'Brooklyn Steel',
    streetAddress: null,
    city: null,
    state: null,
    postalCode: null,
    latitude: null,
    longitude: null,
    ...fields,
  } as Venue;
}

function address(fields: Partial<Venue>) {
  return resolvers.Venue.address(venue(fields));
}

describe('venue.address', () => {
  it('puts the street over the city, state and postal code', () => {
    expect(
      address({
        streetAddress: '319 Frost St',
        city: 'Brooklyn',
        state: 'NY',
        postalCode: '11222',
      })
    ).toBe('319 Frost St\nBrooklyn, NY 11222');
  });

  it('leaves out the parts that are missing', () => {
    expect(address({ city: 'Quincy', state: 'FL', postalCode: '' })).toBe('Quincy, FL');
    expect(address({ streetAddress: 'Spanish Moss Farm', city: 'Quincy' })).toBe(
      'Spanish Moss Farm\nQuincy'
    );
  });

  it('is null without any address', () => {
    expect(address({ postalCode: '' })).toBeNull();
  });
});

describe('saved venues', () => {
  const { updateVenue, removeVenue } = resolvers.Mutation;
  const ADDRESS = { streetAddress: '319 Frost St', city: 'Brooklyn', state: 'NY' };
  const COORDINATES = { latitude: 40.7193, longitude: -73.9389 };

  beforeAll(async () => {
    for (const table of [mediaUploads, shows, venueFeaturedMedia, venues]) {
      const columns = Object.keys(getTableColumns(table)).map((name) => `"${name}"`);
      await db.exec(`create table "${getTableName(table)}" (${columns})`);
    }
  });

  beforeEach(async () => {
    vi.mocked(prepareVenueMaps).mockReset();
    vi.mocked(refreshShowsMap).mockReset();
    geocodePlace.mockReset().mockResolvedValue(null);
    await db.exec('delete from "Show"');
    await db.exec('delete from "Venue"');
    await db.create(venues, { id: 'venue-1', name: 'Brooklyn Steel', slug: 'brooklyn-steel' });
  });

  afterAll(() => db.close());

  describe('updateVenue', () => {
    /** Saves a venue whose lookup waits, and lets it answer once `meanwhile` is done */
    async function saveDuring(meanwhile: () => Promise<unknown>) {
      const started = Promise.withResolvers<void>();
      const delayed = Promise.withResolvers<void>();
      geocodePlace.mockImplementationOnce(async () => {
        started.resolve();
        await delayed.promise;
        return { ...COORDINATES, postalCode: '11222' };
      });
      const save = updateVenue({}, { id: 'venue-1', input: ADDRESS });
      await started.promise;
      await meanwhile();
      delayed.resolve();
      return save;
    }

    it('looks up coordinates when an address is saved without them', async () => {
      geocodePlace.mockResolvedValue({ ...COORDINATES, postalCode: '11222' });

      const saved = await updateVenue({}, { id: 'venue-1', input: ADDRESS });

      expect(saved).toMatchObject({ ...ADDRESS, ...COORDINATES, postalCode: '11222' });
      expect(prepareVenueMaps).toHaveBeenCalledWith('venue-1');
      expect(refreshShowsMap).toHaveBeenCalledOnce();
    });

    it('keeps the coordinates a venue has', async () => {
      await db.update(venues, 'venue-1', COORDINATES);

      const saved = await updateVenue({}, { id: 'venue-1', input: ADDRESS });

      expect(geocodePlace).not.toHaveBeenCalled();
      expect(saved).toMatchObject(COORDINATES);
    });

    it.each([
      { latitude: 40.7, longitude: null },
      { latitude: null, longitude: -73.9 },
      { latitude: 40.7 },
      { longitude: -73.9 },
    ])(
      'rejects half of a coordinate pair %o without overwriting saved ones',
      async (coordinates) => {
        await db.update(venues, 'venue-1', COORDINATES);

        await expect(updateVenue({}, { id: 'venue-1', input: { coordinates } })).rejects.toThrow(
          /Enter both latitude and longitude/
        );
        await expect(db.find(venues, 'venue-1')).resolves.toMatchObject(COORDINATES);
      }
    );

    it('clears both coordinates when null is sent for the pair', async () => {
      await db.update(venues, 'venue-1', COORDINATES);

      const saved = await updateVenue({}, { id: 'venue-1', input: { coordinates: null } });

      expect(saved).toMatchObject({ latitude: null, longitude: null });
    });

    it("doesn't look anything up when the address wasn't saved", async () => {
      await updateVenue({}, { id: 'venue-1', input: { website: 'https://example.com/' } });

      expect(geocodePlace).not.toHaveBeenCalled();
    });

    it('discards a lookup that finishes after another address was saved', async () => {
      const latest = {
        streetAddress: '66 N 6th St',
        city: 'New York',
        postalCode: '11249',
        latitude: 40.7196,
        longitude: -73.9615,
      };
      const first = await saveDuring(async () => {
        const { latitude, longitude, ...input } = latest;
        geocodePlace.mockResolvedValueOnce({ latitude, longitude });
        await updateVenue({}, { id: 'venue-1', input });
      });

      expect(first).toMatchObject(latest);
      await expect(db.find(venues, 'venue-1')).resolves.toMatchObject(latest);
    });

    it('discards a lookup that finishes after coordinates were entered', async () => {
      const coordinates = { latitude: 40.7, longitude: -73.9 };
      const first = await saveDuring(() =>
        updateVenue({}, { id: 'venue-1', input: { coordinates } })
      );

      expect(first).toMatchObject({ ...coordinates, postalCode: null });
    });

    it('keeps a lookup that finishes after a change to something else', async () => {
      const website = 'https://example.com/';
      const first = await saveDuring(() => updateVenue({}, { id: 'venue-1', input: { website } }));

      expect(first).toMatchObject({ ...ADDRESS, ...COORDINATES, website });
    });

    // The admin's form is rebuilt from what was saved whenever this moves
    it('moves its updatedAt with every save, even one that changes nothing', async () => {
      const noon = Date.parse('2027-01-01T12:00:00.000Z');
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(noon);
        const first = await updateVenue({}, { id: 'venue-1', input: { name: 'Brooklyn Steel' } });
        vi.setSystemTime(noon + 5000);
        const second = await updateVenue({}, { id: 'venue-1', input: { name: 'Brooklyn Steel' } });

        expect(resolvers.Venue.updatedAt(first!)).toBe(noon);
        expect(resolvers.Venue.updatedAt(second!)).toBe(noon + 5000);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // A show needs its venue, which the database holds to, so deleting one with shows failed
  // without saying why
  describe('removeVenue', () => {
    it('turns down a venue with shows, saying what to do first', async () => {
      await db.create(shows, { id: 'show-1', venueId: 'venue-1' });

      await expect(removeVenue({}, { ids: ['venue-1'] })).rejects.toMatchObject({
        message:
          "A venue with shows can't be deleted. Move its shows to another venue, or delete them, first.",
      });
      await expect(db.find(venues, 'venue-1')).resolves.not.toBeNull();
    });

    it('deletes venues without shows', async () => {
      await expect(removeVenue({}, { ids: ['venue-1'] })).resolves.toBeTruthy();
      await expect(db.find(venues, 'venue-1')).resolves.toBeNull();
    });
  });
});
