import { getTableColumns, getTableName } from 'remix/data-table';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import db from '#/database/db.ts';
import { cuisines, establishments, neighborhoods } from '#/database/tables.ts';
import { EstablishmentType } from '#types/graphql.ts';

import resolvers from '../Establishment.ts';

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

const ADDRESS = {
  streetAddress: '575 Henry St',
  city: 'Brooklyn',
  state: 'NY',
  postalCode: '11231',
};
const COORDINATES = { latitude: 40.6818, longitude: -74.0003 };
const restaurant = {
  id: 'r1',
  type: EstablishmentType.Restaurant,
  title: 'Lucali',
  slug: 'lucali',
  description: 'Candlelit pies.',
  cuisineId: 'c1',
  neighborhoodId: 'n1',
  ...ADDRESS,
  ...COORDINATES,
};

const { createEstablishment, updateEstablishment, removeCuisine } = resolvers.Mutation;

describe('establishment resolvers', () => {
  beforeAll(async () => {
    for (const table of [cuisines, neighborhoods, establishments]) {
      const columns = Object.keys(getTableColumns(table)).map((name) => `"${name}"`);
      await db.exec(`create table "${getTableName(table)}" (${columns}, primary key ("id"))`);
    }
    await db.create(neighborhoods, { id: 'n1', name: 'Carroll Gardens', slug: 'carroll-gardens' });
  });

  beforeEach(async () => {
    geocodePlace.mockReset().mockResolvedValue(null);
    await db.exec('delete from "Establishment"');
    await db.exec('delete from "Cuisine"');
    await db.create(cuisines, { id: 'c1', name: 'Pizza', slug: 'pizza' });
  });

  afterAll(() => db.close());

  describe('createEstablishment', () => {
    it('makes the slug from the title, and looks the address up', async () => {
      geocodePlace.mockResolvedValue({ ...ADDRESS, ...COORDINATES });

      const input = {
        type: EstablishmentType.Restaurant,
        title: 'Lucali',
        cuisine: 'c1',
        neighborhood: 'n1',
      };
      const saved = await createEstablishment({}, { input });

      expect(geocodePlace).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Lucali', neighborhood: 'Carroll Gardens' })
      );
      expect(saved).toMatchObject({
        slug: 'lucali',
        cuisineId: 'c1',
        neighborhoodId: 'n1',
        ...ADDRESS,
        ...COORDINATES,
      });
    });

    it("keeps an establishment that can't be found", async () => {
      const input = {
        type: EstablishmentType.Bar,
        title: 'Lucali',
        cuisine: '',
        neighborhood: '  ',
      };
      await expect(createEstablishment({}, { input })).resolves.toMatchObject({
        title: 'Lucali',
        cuisineId: null,
        neighborhoodId: null,
        latitude: null,
        longitude: null,
      });
    });
  });

  describe('updateEstablishment', () => {
    beforeEach(async () => {
      await db.create(establishments, restaurant);
    });

    it("leaves the coordinates alone when the address didn't change", async () => {
      const saved = await updateEstablishment(
        {},
        { id: 'r1', input: { ...ADDRESS, title: "Lucali's" } }
      );

      expect(geocodePlace).not.toHaveBeenCalled();
      expect(saved).toMatchObject(COORDINATES);
    });

    it('looks up another address, without the coordinates of the last', async () => {
      const input = { ...ADDRESS, streetAddress: '1 Court St' };
      const saved = await updateEstablishment({}, { id: 'r1', input });

      expect(geocodePlace).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Lucali', streetAddress: '1 Court St' })
      );
      expect(saved).toMatchObject({ latitude: null, longitude: null });
    });

    it('leaves the old locality out of a neighborhood lookup and saves its replacement', async () => {
      const westVillage = {
        streetAddress: '7 Carmine St',
        city: 'New York',
        state: 'NY',
        postalCode: '10014',
        latitude: 40.7306,
        longitude: -74.0021,
      };
      geocodePlace.mockResolvedValue(westVillage);

      const saved = await updateEstablishment(
        {},
        { id: 'r1', input: { ...ADDRESS, streetAddress: '' } }
      );

      expect(geocodePlace).toHaveBeenCalledWith(
        expect.objectContaining({
          streetAddress: null,
          city: null,
          state: null,
          postalCode: null,
        })
      );
      expect(saved).toMatchObject(westVillage);
    });

    it('clears old locality parts that a replacement lookup does not return', async () => {
      const replacement = {
        streetAddress: '7 Carmine St',
        city: 'New York',
        state: 'NY',
        latitude: 40.7306,
        longitude: -74.0021,
      };
      geocodePlace.mockResolvedValue(replacement);

      const saved = await updateEstablishment(
        {},
        { id: 'r1', input: { ...ADDRESS, streetAddress: '' } }
      );

      expect(saved).toMatchObject({ ...replacement, postalCode: null });
    });

    it('uses the city when the street is cleared without a neighborhood', async () => {
      const withoutStreet = { ...ADDRESS, streetAddress: null };
      const saved = await updateEstablishment(
        {},
        { id: 'r1', input: { ...withoutStreet, neighborhood: null } }
      );

      expect(geocodePlace).toHaveBeenCalledWith(expect.objectContaining(withoutStreet));
      expect(saved).toMatchObject(withoutStreet);
    });

    it('keeps the submitted locality when a fresh neighborhood lookup fails', async () => {
      const input = { ...ADDRESS, streetAddress: null, city: 'New York' };

      const saved = await updateEstablishment({}, { id: 'r1', input });

      expect(geocodePlace).toHaveBeenCalledWith(
        expect.objectContaining({ city: 'New York', state: null, postalCode: null })
      );
      expect(saved).toMatchObject({ ...input, latitude: null, longitude: null });
    });

    it('discards a lookup that finishes after another address was saved', async () => {
      const started = Promise.withResolvers<void>();
      const delayed = Promise.withResolvers<void>();
      geocodePlace.mockImplementationOnce(async () => {
        started.resolve();
        await delayed.promise;
        return { ...COORDINATES, city: 'Brooklyn' };
      });
      const first = updateEstablishment(
        {},
        { id: 'r1', input: { streetAddress: '1 Court St', city: null } }
      );
      await started.promise;

      const input = { streetAddress: '7 Carmine St', city: 'New York', postalCode: '10014' };
      const coordinates = { latitude: 40.7306, longitude: -74.0021 };
      geocodePlace.mockResolvedValueOnce(coordinates);
      await updateEstablishment({}, { id: 'r1', input });
      delayed.resolve();

      const latest = { ...input, ...coordinates };
      await expect(first).resolves.toMatchObject(latest);
      await expect(db.find(establishments, 'r1')).resolves.toMatchObject(latest);
    });

    it('keeps a lookup that finishes after a change to something else', async () => {
      const started = Promise.withResolvers<void>();
      const delayed = Promise.withResolvers<void>();
      geocodePlace.mockImplementationOnce(async () => {
        started.resolve();
        await delayed.promise;
        return { ...COORDINATES, city: 'Brooklyn' };
      });
      const first = updateEstablishment(
        {},
        { id: 'r1', input: { streetAddress: '1 Court St', city: null } }
      );
      await started.promise;

      const description = 'Cash only.';
      await updateEstablishment({}, { id: 'r1', input: { description } });
      delayed.resolve();

      const expected = {
        streetAddress: '1 Court St',
        city: 'Brooklyn',
        description,
        ...COORDINATES,
      };
      await expect(first).resolves.toMatchObject(expected);
      await expect(db.find(establishments, 'r1')).resolves.toMatchObject(expected);
    });

    it("turns down an establishment that isn't there", async () => {
      await expect(updateEstablishment({}, { id: 'r9', input: {} })).rejects.toThrow(
        'Record not found'
      );
    });
  });

  describe('removeCuisine', () => {
    it('turns down a cuisine with establishments, saying what to do first', async () => {
      await db.create(establishments, restaurant);
      await expect(removeCuisine({}, { ids: ['c1'] })).rejects.toMatchObject({
        message:
          "A cuisine that a restaurant or bar has can't be deleted. Pick another for it, or clear it, first.",
      });
      await expect(db.find(cuisines, 'c1')).resolves.not.toBeNull();
    });

    it('deletes a cuisine without establishments', async () => {
      await expect(removeCuisine({}, { ids: ['c1'] })).resolves.toBeTruthy();
      await expect(db.find(cuisines, 'c1')).resolves.toBeNull();
    });
  });

  describe('establishments', () => {
    it('searches by cuisine, neighborhood and description as well as title and address', async () => {
      await db.create(establishments, restaurant);
      for (const search of [
        'Pizza',
        'Carroll Gardens',
        'Candlelit',
        'Lucali',
        'Henry',
        'NY',
        '11231',
      ]) {
        const page = await resolvers.Query.establishments({}, { search });
        expect(page.edges.map(({ node }) => node.id)).toEqual(['r1']);
      }
      const page = await resolvers.Query.establishments({}, { search: 'Thai' });
      expect(page.edges).toEqual([]);
    });
  });
});
