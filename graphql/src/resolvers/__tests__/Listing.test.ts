import { beforeEach, describe, expect, it, vi } from 'vitest';

import { shows as showsTable } from '#/database/tables.ts';
import type { Listing } from '#/listings/types.ts';

import resolvers from '../Listing.ts';

const { db, fillAppleMusicLater, getListings, refreshShowsMap, tx } = vi.hoisted(() => ({
  db: { find: vi.fn(), transaction: vi.fn() },
  fillAppleMusicLater: vi.fn(),
  getListings: vi.fn(),
  refreshShowsMap: vi.fn(),
  tx: { create: vi.fn(), createMany: vi.fn(), findMany: vi.fn(), query: vi.fn() },
}));

vi.mock('#/database/db.ts', () => ({ default: db }));
vi.mock('#/jobs/shows-map.ts', () => ({ refreshShowsMap }));
vi.mock('#/listings/index.ts', async () => ({
  ...(await vi.importActual<typeof import('#/listings/match.ts')>('#/listings/match.ts')),
  getListings,
}));
vi.mock('../utils/appleMusicData.ts', () => ({ fillAppleMusicLater }));

const listing: Listing = {
  source: 'ticketmaster',
  sourceId: 'listing-1',
  localDate: '2027-01-15',
  localTime: '20:00',
  startsAt: new Date('2027-01-16T01:00:00Z'),
  timeZone: 'America/New_York',
  headliners: ['Phish'],
  support: [],
  status: null,
  cancelled: false,
  url: null,
};

const importListing = (sourceId: string) =>
  resolvers.Mutation.importListings(
    {},
    { venueId: 'venue-1', input: [{ sourceId, artists: ['Phish'] }] }
  );

describe('importListings', () => {
  const committed = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    db.find.mockResolvedValue({ id: 'venue-1', listingsUrl: 'https://example.com/venue' });
    getListings.mockResolvedValue({ source: 'ticketmaster', listings: [listing] });
    tx.findMany.mockResolvedValue([]);
    const artists = {
      select: () => artists,
      all: async () => [{ id: 'artist-phish', name: 'Phish', slug: 'phish' }],
    };
    tx.query.mockReturnValue(artists);
    db.transaction.mockImplementation(async (save) => {
      const result = await save(tx);
      committed();
      return result;
    });
  });

  it("redraws the shows' map once the shows are saved", async () => {
    await expect(importListing('listing-1')).resolves.toEqual({
      artistsCreated: 0,
      showsCreated: 1,
    });
    expect(tx.create).toHaveBeenCalledWith(
      showsTable,
      expect.objectContaining({ venueId: 'venue-1', sourceId: 'listing-1' })
    );
    expect(refreshShowsMap).toHaveBeenCalledOnce();
    expect(committed).toHaveBeenCalledBefore(refreshShowsMap);
  });

  it('leaves the map alone when the import fails', async () => {
    await expect(importListing('listing-2')).rejects.toThrow('Listing listing-2 is gone');
    expect(refreshShowsMap).not.toHaveBeenCalled();
  });
});
