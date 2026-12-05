import { ilike, inList, or, type TableRow } from 'remix/data-table';
import type { Resolvers } from 'types/graphql';

import { oncePerTick } from '#/database/batch';
import db from '#/database/db';
import { containing } from '#/database/search';
import type { Loaded } from '#/database/tables';
import {
  newId,
  shows,
  venueFeaturedMedia,
  venueFeaturedMediaUpload,
  venueMedia,
  venues,
} from '#/database/tables';
import { ADDRESS_FIELDS, geocodeVenue } from '#/geocode';
import { getUniqueSlug, slugsIn } from '#/models/utils';

import { parseConnection } from './utils/collection';
import { badInput, parseInput, removeRows, resolveJoin, unique } from './utils/helpers';
import { createVenueSchema, updateVenueSchema } from './validations';

type Venue = TableRow<typeof venues>;

/** A venue, with its featured media when its query loaded them */
export type VenueSource = Venue & { featuredMedia?: Loaded<typeof venueMedia> };

const withMedia = { with: { featuredMedia: venueMedia } };

/**
 * A venue by its slug. A venue's page asks for the venue, for its shows to come and for the ones
 * attended, each by the slug, and the three share the lookup.
 */
export const venueBySlug = oncePerTick((slug: string) => db.findOne(venues, { where: { slug } }));

const resolvers = {
  Venue: {
    // "Street" over "City, ST 12345", leaving out whatever isn't set
    address(venue) {
      const region = [venue.state, venue.postalCode].filter(Boolean).join(' ');
      const locality = [venue.city, region].filter(Boolean).join(', ');
      return [venue.streetAddress?.trim(), locality].filter(Boolean).join('\n') || null;
    },
    coordinates(venue) {
      if (venue.latitude === null && venue.longitude === null) return null;
      return { latitude: venue.latitude, longitude: venue.longitude };
    },
    featuredMedia(venue) {
      return resolveJoin(venue.featuredMedia, 'media', () =>
        db.findMany(venueFeaturedMedia, {
          where: { venueId: venue.id },
          orderBy: ['position', 'asc'],
          with: { media: venueFeaturedMediaUpload },
        })
      );
    },
  },
  Query: {
    async venues(_, args) {
      const { search, filtered, ...connectionArgs } = args;
      let query = db.query(venues);
      if (search) {
        const pattern = containing(search);
        query = query.where(
          or(
            ilike('name', pattern),
            ilike('slug', pattern),
            ilike('city', pattern),
            ilike('state', pattern)
          )
        );
      }
      if (filtered) {
        query = query.where({ excludeFromSearch: false, permanentlyClosed: false });
      }
      return parseConnection(
        {
          count: () => query.count(),
          findMany: ({ skip, take }) =>
            query
              .with(withMedia.with)
              .orderBy('name', 'asc')
              .orderBy('id', 'asc')
              .offset(skip)
              .limit(take)
              .all(),
        },
        connectionArgs
      );
    },

    async venue(_, { id, slug }) {
      if (id) {
        return db.find(venues, id, withMedia);
      }
      if (slug) {
        // The lookup the page's lists of shows share, so `featuredMedia` loads the media if asked
        return venueBySlug(slug);
      }
      return null;
    },
  },
  Mutation: {
    async createVenue(_, { input }) {
      const { featuredMedia, coordinates, ...data } = parseInput(createVenueSchema, input);
      const media = unique(featuredMedia ?? []);
      const slug = await getUniqueSlug(slugsIn(db, venues), data.name);
      // Look the venue up unless its coordinates were entered
      const location =
        typeof coordinates?.latitude === 'number' && typeof coordinates.longitude === 'number'
          ? { latitude: coordinates.latitude, longitude: coordinates.longitude }
          : await geocodeVenue(data);
      const id = newId();
      await db.transaction(async (tx) => {
        await tx.create(venues, { ...data, ...location, id, slug });
        if (media.length) {
          await tx.createMany(
            venueFeaturedMedia,
            media.map((mediaId, position) => ({ venueId: id, mediaId, position }))
          );
        }
      });
      return db.find(venues, id, withMedia);
    },

    async updateVenue(_, { id, input }) {
      const { featuredMedia, coordinates, ...data } = parseInput(updateVenueSchema, input);
      const changes: Partial<Venue> = { ...data };
      if (coordinates) {
        changes.latitude = coordinates.latitude;
        changes.longitude = coordinates.longitude;
      }
      // The media and the rest are saved together, so media that can't be saved aren't lost
      const venue = await db.transaction(async (tx) => {
        if (featuredMedia !== undefined) {
          const media = unique(featuredMedia ?? []);
          await tx.deleteMany(venueFeaturedMedia, { where: { venueId: id } });
          if (media.length) {
            await tx.createMany(
              venueFeaturedMedia,
              media.map((mediaId, position) => ({ venueId: id, mediaId, position }))
            );
          }
        }
        return tx.update(venues, id, changes, withMedia);
      });

      // Saving an address for a venue without coordinates looks it up, which also fills in any
      // empty part of its address
      const addressSaved = ADDRESS_FIELDS.some((field) => data[field] !== undefined);
      if (!addressSaved || (venue.latitude !== null && venue.longitude !== null)) {
        return venue;
      }
      const location = await geocodeVenue(venue);
      return location ? db.update(venues, id, location, withMedia) : venue;
    },

    async removeVenue(_, { ids }) {
      // A show needs its venue, which the database holds to
      const venueIds = ids.filter((id) => id !== null);
      if (venueIds.length && (await db.count(shows, { where: inList('venueId', venueIds) }))) {
        throw badInput(
          "A venue with shows can't be deleted. Move its shows to another venue, or delete them, first."
        );
      }
      return removeRows(venues, ids);
    },
  },
} satisfies Resolvers;

export default resolvers;
