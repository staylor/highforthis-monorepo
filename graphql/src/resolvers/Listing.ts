import { and, gte, inList, or, type Database } from 'remix/data-table';

import { calendarDate } from '@highforthis/shared/time';

import db from '#/database/db.ts';
import { artists, newId, showArtists, showLineup, shows, venues } from '#/database/tables.ts';
import { refreshShowsMap } from '#/jobs/shows-map.ts';
import { getListings, matchListing } from '#/listings/index.ts';
import type { Resolvers } from '#types/graphql.ts';

import { fillAppleMusicLater } from './utils/appleMusicData.ts';
import { addList, badInput, parseInput } from './utils/helpers.ts';
import { namedRecords } from './utils/named.ts';
import { importListingsSchema } from './validations.ts';

/**
 * The venue's shows a listing could already be: the ones added from the listings, and those from
 * two days ago on. Listings start today; the margin covers shows in other time zones.
 */
function matchingShows(database: Database, venueId: string, sourceIds: string[]) {
  return database.findMany(shows, {
    where: and(
      { venueId },
      or(
        gte('localDate', calendarDate(Date.now()).subtract({ days: 2 }).toString()),
        inList('sourceId', sourceIds)
      )
    ),
    with: { artists: showLineup },
  });
}

async function venueListingsUrl(venueId: string) {
  const venue = await db.find(venues, venueId);
  if (!venue) {
    throw badInput('Venue not found.');
  }
  if (!venue.listingsUrl) {
    throw badInput("This venue doesn't have a listings page.");
  }
  return venue.listingsUrl;
}

const resolvers = {
  Query: {
    async venueListings(_, { venueId }) {
      let result;
      try {
        result = await getListings(await venueListingsUrl(venueId));
      } catch (error) {
        return { source: null, error: (error as Error).message, listings: [] };
      }

      // The artists are found as importing them would find them
      const [candidates, named] = await Promise.all([
        matchingShows(
          db,
          venueId,
          result.listings.map(({ sourceId }) => sourceId)
        ),
        namedRecords(db, artists),
      ]);

      return {
        source: result.source,
        error: null,
        listings: result.listings.map((listing) => ({
          ...listing,
          ...matchListing(listing, candidates),
          newArtists: [...listing.headliners, ...listing.support].filter(
            (name) => !named.find(name)
          ),
        })),
      };
    },
  },
  Mutation: {
    async importListings(_, { venueId, input }) {
      const selections = new Map(
        parseInput(importListingsSchema, input).map((selection) => [selection.sourceId, selection])
      );
      const { listings } = await getListings(await venueListingsUrl(venueId));
      const byId = new Map(listings.map((listing) => [listing.sourceId, listing]));
      const newArtists: string[] = [];

      const result = await db.transaction(
        async (tx) => {
          const candidates = await matchingShows(tx, venueId, [...selections.keys()]);
          const named = await namedRecords(tx, artists);
          let showsCreated = 0;

          for (const { sourceId, artists: names } of selections.values()) {
            const listing = byId.get(sourceId);
            if (!listing?.localDate || listing.cancelled) {
              throw badInput(`Listing ${sourceId} is gone, cancelled, or doesn't have a date yet.`);
            }
            if (matchListing(listing, candidates).show) {
              continue;
            }

            const lineup = await named.ids(names);
            const showId = newId();
            await tx.create(shows, {
              id: showId,
              attended: false,
              localDate: listing.localDate,
              localTime: listing.localTime,
              timeZone: listing.timeZone,
              startsAt: listing.startsAt,
              url: listing.url,
              venueId,
              source: listing.source,
              sourceId,
            });
            await addList(tx, showArtists, { showId }, 'artistId', lineup);
            showsCreated += 1;
          }

          newArtists.push(...named.added);
          return { artistsCreated: named.added.length, showsCreated };
        },
        { isolationLevel: 'serializable' }
      );
      fillAppleMusicLater(newArtists);
      refreshShowsMap();
      return result;
    },
  },
} satisfies Resolvers;

export default resolvers;
