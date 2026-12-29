import { inList } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cuisines, establishments } from '#/database/tables.ts';
import { EstablishmentType } from '#types/graphql.ts';

import resolvers, { type EstablishmentSource } from '../Establishment.ts';

const { db, geocodePlace } = vi.hoisted(() => {
  const mocks = {
    count: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
    find: vi.fn(),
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

    const input = { type: EstablishmentType.Bar, title: 'Lucali' };
    await expect(createEstablishment({}, { input })).resolves.toEqual(establishment());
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
        "A cuisine that a restaurant or bar has can't be deleted. Pick another for it first.",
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
