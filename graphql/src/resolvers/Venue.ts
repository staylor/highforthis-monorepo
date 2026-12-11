import { inList, type TableRow } from 'remix/data-table';

import { oncePerTick } from '#/database/batch.ts';
import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  newId,
  shows,
  venueFeaturedMedia,
  venueFeaturedMediaUpload,
  venueMedia,
  venues,
} from '#/database/tables.ts';
import { ADDRESS_FIELDS, geocodeVenue } from '#/geocode.ts';
import type { Resolvers } from '#types/graphql.ts';

import { parseConnection } from './utils/collection.ts';
import {
  addList,
  badInput,
  parseInput,
  removeRows,
  replaceList,
  resolveJoin,
} from './utils/helpers.ts';
import { createVenueSchema, updateVenueSchema } from './validations.ts';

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
        query = query.where(anyContaining(search, ['name', 'slug', 'city', 'state']));
      }
      if (filtered) {
        query = query.where({ excludeFromSearch: false, permanentlyClosed: false });
      }
      return parseConnection(
        query,
        query.with(withMedia.with).orderBy('name', 'asc').orderBy('id', 'asc'),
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
      const slug = await uniqueSlug(db, venues, data.name);
      // Look the venue up unless its coordinates were entered
      const location =
        typeof coordinates?.latitude === 'number' && typeof coordinates.longitude === 'number'
          ? { latitude: coordinates.latitude, longitude: coordinates.longitude }
          : await geocodeVenue(data);
      const id = newId();
      await db.transaction(async (tx) => {
        await tx.create(venues, { ...data, ...location, id, slug });
        await addList(tx, venueFeaturedMedia, { venueId: id }, 'mediaId', featuredMedia ?? []);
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
          await replaceList(
            tx,
            venueFeaturedMedia,
            { venueId: id },
            'mediaId',
            featuredMedia ?? []
          );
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
