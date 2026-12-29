import { inList, or } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { anyContaining } from '#/database/search.ts';
import { cuisines, establishments, neighborhoods } from '#/database/tables.ts';
import { EstablishmentType } from '#types/graphql.ts';

import resolvers, { type EstablishmentSource } from '../Establishment.ts';

const { db, geocodePlace } = vi.hoisted(() => {
  const mocks = {
    count: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
    find: vi.fn(),
    query: vi.fn(),
    update: vi.fn(),
  };
  return {
    db: { ...mocks, transaction: (save: (tx: unknown) => unknown) => save(mocks) },
    geocodePlace: vi.fn(),
  };
});

vi.mock('#/database/db.ts', () => ({ default: db }));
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

const establishment = (fields: Partial<EstablishmentSource> = {}) =>
  ({
    id: 'r1',
    type: 'RESTAURANT',
    title: 'Lucali',
    slug: 'lucali',
    streetAddress: null,
    city: null,
    state: null,
    postalCode: null,
    latitude: null,
    longitude: null,
    cuisine: null,
    neighborhood: { id: 'n1', name: 'Carroll Gardens' },
    ...fields,
  }) as EstablishmentSource;

const { createEstablishment, updateEstablishment, removeCuisine } = resolvers.Mutation;

describe('createEstablishment', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('makes the slug from the title, and looks the address up', async () => {
    db.count.mockResolvedValue(0);
    db.find.mockResolvedValue(establishment());
    db.update.mockResolvedValue(establishment({ ...ADDRESS, ...COORDINATES }));
    geocodePlace.mockResolvedValue({ ...ADDRESS, ...COORDINATES });

    const input = {
      type: EstablishmentType.Restaurant,
      title: 'Lucali',
      cuisine: 'c1',
      neighborhood: 'n1',
    };
    const saved = await createEstablishment({}, { input });

    expect(db.create).toHaveBeenCalledWith(
      establishments,
      expect.objectContaining({ slug: 'lucali', cuisineId: 'c1', neighborhoodId: 'n1' })
    );
    expect(geocodePlace).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Lucali', neighborhood: 'Carroll Gardens' })
    );
    expect(saved).toMatchObject(ADDRESS);
  });

  it("keeps an establishment that can't be found", async () => {
    db.count.mockResolvedValue(0);
    db.find.mockResolvedValue(establishment());
    geocodePlace.mockResolvedValue(null);

    const input = { type: EstablishmentType.Bar, title: 'Lucali', cuisine: '', neighborhood: '  ' };
    await expect(createEstablishment({}, { input })).resolves.toEqual(establishment());
    expect(db.create).toHaveBeenCalledWith(
      establishments,
      expect.objectContaining({ cuisineId: null, neighborhoodId: null })
    );
    expect(db.update).not.toHaveBeenCalled();
  });
});

describe('updateEstablishment', () => {
  const located = establishment({ ...ADDRESS, ...COORDINATES });

  beforeEach(() => {
    vi.resetAllMocks();
    db.update.mockImplementation(async (_table, _id, changes) => ({ ...located, ...changes }));
  });

  it("leaves the coordinates alone when the address didn't change", async () => {
    db.find.mockResolvedValue(located);

    await updateEstablishment({}, { id: 'r1', input: { ...ADDRESS, title: "Lucali's" } });

    expect(geocodePlace).not.toHaveBeenCalled();
    expect(db.update.mock.calls[0][2]).not.toHaveProperty('latitude');
  });

  it('looks up another address, without the coordinates of the last', async () => {
    db.find.mockResolvedValue(located);
    geocodePlace.mockResolvedValue(null);

    const input = { ...ADDRESS, streetAddress: '1 Court St' };
    const saved = await updateEstablishment({}, { id: 'r1', input });

    expect(geocodePlace).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Lucali', streetAddress: '1 Court St' })
    );
    expect(saved).toMatchObject({ latitude: null, longitude: null });
  });

  it('drops the old city, state and ZIP when the street address is cleared for a fresh lookup', async () => {
    db.find.mockResolvedValue(located);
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

  it("turns down an establishment that isn't there", async () => {
    db.find.mockResolvedValue(null);

    await expect(updateEstablishment({}, { id: 'r9', input: {} })).rejects.toThrow(
      'Record not found'
    );
  });
});

describe('removeCuisine', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('turns down a cuisine with establishments, saying what to do first', async () => {
    db.count.mockResolvedValue(1);

    await expect(removeCuisine({}, { ids: ['c1'] })).rejects.toMatchObject({
      message:
        "A cuisine that a restaurant or bar has can't be deleted. Pick another for it, or clear it, first.",
    });
    expect(db.count).toHaveBeenCalledWith(establishments, { where: inList('cuisineId', ['c1']) });
    expect(db.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes a cuisine without establishments', async () => {
    db.count.mockResolvedValue(0);

    await expect(removeCuisine({}, { ids: ['c1'] })).resolves.toBeTruthy();
    expect(db.deleteMany).toHaveBeenCalledWith(cuisines, { where: inList('id', ['c1']) });
  });
});

describe('establishments', () => {
  it('searches by cuisine and neighborhood as well as title and address', async () => {
    const establishmentsQuery = {
      where: vi.fn().mockReturnThis(),
      with: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      count: vi.fn().mockResolvedValue(1),
      offset: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      all: vi.fn().mockResolvedValue([establishment()]),
    };
    const termQuery = (ids: string[]) => ({
      where: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      all: vi.fn().mockResolvedValue(ids.map((id) => ({ id }))),
    });
    db.query.mockImplementation((table) => {
      if (table === cuisines) return termQuery(['c1']);
      if (table === neighborhoods) return termQuery(['n1']);
      return establishmentsQuery;
    });

    await resolvers.Query.establishments({}, { search: 'Pizza' });

    expect(establishmentsQuery.where).toHaveBeenCalledWith(
      or(
        anyContaining('Pizza', ['title', 'slug', 'streetAddress', 'city', 'state', 'postalCode']),
        inList('cuisineId', ['c1']),
        inList('neighborhoodId', ['n1'])
      )
    );
  });
});
