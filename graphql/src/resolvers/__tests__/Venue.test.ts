import { inList, type TableRow } from 'remix/data-table';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shows, type venues } from '#/database/tables.ts';
import { prepareVenueMaps } from '#/jobs/venue-maps.ts';

import resolvers from '../Venue.ts';

type Venue = TableRow<typeof venues>;

const { count, deleteMany, update, geocodeVenue } = vi.hoisted(() => ({
  count: vi.fn(),
  deleteMany: vi.fn(),
  update: vi.fn(),
  geocodeVenue: vi.fn(),
}));

vi.mock('#/database/db.ts', () => {
  // The featured media and the venue are saved in a transaction
  const db = {
    count,
    deleteMany,
    update,
    transaction: (save: (tx: unknown) => unknown) => save(db),
  };
  return { default: db };
});
vi.mock('#/geocode.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#/geocode.ts')>()),
  geocodeVenue,
}));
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

describe('updateVenue', () => {
  const saved = { streetAddress: '319 Frost St', city: 'Brooklyn', state: 'NY' };

  beforeEach(() => {
    update.mockReset();
    geocodeVenue.mockReset();
  });

  it('looks up coordinates when an address is saved without them', async () => {
    update.mockImplementation(async (_table, _id, changes) => venue({ ...saved, ...changes }));
    geocodeVenue.mockResolvedValue({ latitude: 40.7193, longitude: -73.9389 });

    const result = await resolvers.Mutation.updateVenue({}, { id: 'venue-1', input: saved });

    expect(result).toMatchObject({ latitude: 40.7193, longitude: -73.9389 });
    expect(prepareVenueMaps).toHaveBeenCalledWith('venue-1');
  });

  it('keeps the coordinates a venue has', async () => {
    update.mockResolvedValue(venue({ ...saved, latitude: 40.7, longitude: -73.9 }));

    await resolvers.Mutation.updateVenue({}, { id: 'venue-1', input: saved });

    expect(geocodeVenue).not.toHaveBeenCalled();
  });

  it("doesn't look anything up when the address wasn't saved", async () => {
    update.mockResolvedValue(venue({}));

    await resolvers.Mutation.updateVenue({}, { id: 'venue-1', input: { excludeFromSearch: true } });

    expect(geocodeVenue).not.toHaveBeenCalled();
  });
});

// A show needs its venue, which the database holds to, so deleting one with shows failed
// without saying why
describe('removeVenue', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('turns down a venue with shows, saying what to do first', async () => {
    count.mockResolvedValue(2);

    await expect(resolvers.Mutation.removeVenue({}, { ids: ['venue-1'] })).rejects.toMatchObject({
      message:
        "A venue with shows can't be deleted. Move its shows to another venue, or delete them, first.",
    });
    expect(count).toHaveBeenCalledWith(shows, { where: inList('venueId', ['venue-1']) });
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('deletes venues without shows', async () => {
    count.mockResolvedValue(0);

    await expect(resolvers.Mutation.removeVenue({}, { ids: ['venue-1'] })).resolves.toBeTruthy();
    expect(deleteMany).toHaveBeenCalledOnce();
  });
});
