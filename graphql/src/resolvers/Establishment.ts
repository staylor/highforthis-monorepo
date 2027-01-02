import { inList, or, sql, type TableRow } from 'remix/data-table';

import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import type { Loaded } from '#/database/tables.ts';
import {
  cuisines,
  neighborhoods,
  newId,
  establishmentCuisine,
  establishmentNeighborhood,
  establishments,
} from '#/database/tables.ts';
import { ADDRESS_FIELDS, geocodePlace } from '#/geocode.ts';
import { refreshPlacesMaps } from '#/jobs/shows-map.ts';
import { EstablishmentType, type Resolvers } from '#types/graphql.ts';

import { formatAddress, pointCoordinates } from './utils/address.ts';
import { parseConnection } from './utils/collection.ts';
import { cuisineEmoji } from './utils/cuisine-emoji.ts';
import { badInput, parseInput, removeRows, timestampResolver, updateRow } from './utils/helpers.ts';
import { termResolvers } from './utils/terms.ts';
import { createEstablishmentSchema, updateEstablishmentSchema } from './validations.ts';

/** A restaurant or a bar, with its cuisine and neighborhood, which every query here loads */
export type EstablishmentSource = TableRow<typeof establishments> & {
  cuisine: Loaded<typeof establishmentCuisine>;
  neighborhood: Loaded<typeof establishmentNeighborhood>;
};

export type CuisineSource = TableRow<typeof cuisines>;

export const withTerms = {
  with: { cuisine: establishmentCuisine, neighborhood: establishmentNeighborhood },
};

const cuisineTerms = termResolvers(cuisines, 'cuisineId', 'cuisine');
const neighborhoodTerms = termResolvers(neighborhoods, 'neighborhoodId', 'neighborhood');

function cleanAddress(
  input: Partial<Record<(typeof ADDRESS_FIELDS)[number], string | null | undefined>>
) {
  const cleaned: Partial<Record<(typeof ADDRESS_FIELDS)[number], string | null>> = {};
  for (const field of ADDRESS_FIELDS) {
    if (input[field] !== undefined) {
      cleaned[field] = input[field]?.trim() || null;
    }
  }
  return cleaned;
}

/**
 * The coordinates an input sets: a pair that was entered, or none, which has the address looked up.
 * Undefined when it leaves them to the address.
 */
function enteredCoordinates(
  coordinates: { latitude?: number | null; longitude?: number | null } | null | undefined
) {
  if (coordinates === undefined) return undefined;
  const { latitude = null, longitude = null } = coordinates ?? {};
  return latitude === null || longitude === null
    ? { latitude: null, longitude: null }
    : { latitude, longitude };
}

/**
 * An establishment that was just saved, with its coordinates and whichever parts of its address were
 * left empty, when it has no coordinates yet and Google can find it
 */
async function locate(
  establishment: EstablishmentSource,
  before?: TableRow<typeof establishments>
) {
  if (establishment.latitude !== null && establishment.longitude !== null) return establishment;
  const place = {
    ...establishment,
    name: establishment.title,
    neighborhood: establishment.neighborhood?.name,
  };
  // Clearing the street asks for a fresh lookup. With a neighborhood to go by, leave the old
  // locality out of the search, and clear any unreplaced parts once Google supplies a replacement.
  const replaced: Partial<Record<(typeof ADDRESS_FIELDS)[number], null>> = {};
  if (before?.streetAddress && !place.streetAddress && place.neighborhood?.trim()) {
    for (const field of ADDRESS_FIELDS) {
      if (place[field] === before[field]) {
        place[field] = null;
        replaced[field] = null;
      }
    }
  }
  const location = await geocodePlace(place);
  // Coordinates alone can't replace a missing street. Keep the locality and allow another lookup.
  if (!location || !(place.streetAddress || location.streetAddress?.trim())) return establishment;

  // The lookup can finish after another edit, so it's saved only while the establishment still has
  // what was looked up. Otherwise, return what's there now.
  const { id, title, neighborhoodId, streetAddress, city, state, postalCode, latitude, longitude } =
    establishment;
  const where = {
    id,
    title,
    neighborhoodId,
    streetAddress,
    city,
    state,
    postalCode,
    latitude,
    longitude,
  };
  await db.transaction(async (tx) => {
    // A neighborhood can be renamed without changing its ID. When its name was in the search,
    // hold it steady from the check through the write, after the network request has finished.
    if (place.neighborhood && !(place.streetAddress && place.city)) {
      const lock = tx.dialect === 'postgres' ? sql`for share` : sql``;
      const { rows } = await tx.exec(sql`
        select name from "Neighborhood" where id = ${neighborhoodId} ${lock}
      `);
      if (rows?.[0]?.name !== place.neighborhood) return;
    }
    await tx.updateMany(establishments, { ...replaced, ...location }, { where });
  });
  return db.find(establishments, id, withTerms);
}

const resolvers = {
  Cuisine: {
    emoji: ({ slug }) => cuisineEmoji(slug),
  },
  Establishment: {
    address: formatAddress,
    coordinates: pointCoordinates,
    emoji: ({ type, cuisine }) =>
      type === EstablishmentType.Bar ? '🍸' : cuisineEmoji(cuisine?.slug),
    updatedAt: timestampResolver('updatedAt'),
  },
  Query: {
    cuisines: (_, args) => cuisineTerms.list(args),
    cuisine: (_, { id }) => cuisineTerms.find(id),
    neighborhoods: (_, args) => neighborhoodTerms.list(args),
    neighborhood: (_, { id }) => neighborhoodTerms.find(id),

    async establishments(_, { search, type, ...connectionArgs }) {
      let query = db.query(establishments);
      if (search) {
        const termMatch = anyContaining(search, ['name', 'slug']);
        const [cuisineMatches, neighborhoodMatches] = await Promise.all([
          db.query(cuisines).where(termMatch).select('id').all(),
          db.query(neighborhoods).where(termMatch).select('id').all(),
        ]);
        query = query.where(
          or(
            anyContaining(search, [
              'title',
              'slug',
              'description',
              'streetAddress',
              'city',
              'state',
              'postalCode',
            ]),
            inList(
              'cuisineId',
              cuisineMatches.map((match) => match.id)
            ),
            inList(
              'neighborhoodId',
              neighborhoodMatches.map((match) => match.id)
            )
          )
        );
      }
      if (type) {
        query = query.where({ type });
      }
      return parseConnection(
        query,
        query.with(withTerms.with).orderBy('title', 'asc').orderBy('id', 'asc'),
        connectionArgs
      );
    },
    establishment: (_, { id }) => db.find(establishments, id, withTerms),
  },
  Mutation: {
    createCuisine: (_, { input }) => cuisineTerms.create(input),
    updateCuisine: (_, { id, input }) => cuisineTerms.update(id, input),
    removeCuisine: (_, { ids }) => cuisineTerms.remove(ids),
    createNeighborhood: (_, { input }) => neighborhoodTerms.create(input),
    updateNeighborhood: (_, { id, input }) => neighborhoodTerms.update(id, input),
    removeNeighborhood: (_, { ids }) => neighborhoodTerms.remove(ids),

    async createEstablishment(_, { input }) {
      const { cuisine, neighborhood, coordinates, ...data } = parseInput(
        createEstablishmentSchema,
        input
      );
      const address = cleanAddress(data);
      const id = newId();
      await db.transaction(async (tx) => {
        const slug = await uniqueSlug(tx, establishments, data.title);
        await tx.create(establishments, {
          ...data,
          ...address,
          ...enteredCoordinates(coordinates),
          id,
          slug,
          cuisineId: cuisine,
          neighborhoodId: neighborhood,
        });
      });
      const establishment = await db.find(establishments, id, withTerms);
      const saved = establishment && (await locate(establishment));
      refreshPlacesMaps();
      return saved;
    },

    async updateEstablishment(_, { id, input }) {
      const { cuisine, neighborhood, coordinates, ...data } = parseInput(
        updateEstablishmentSchema,
        input
      );
      const address = cleanAddress(data);
      const entered = enteredCoordinates(coordinates);
      const { before, establishment, moved } = await updateRow(() =>
        db.transaction(async (tx) => {
          if (tx.dialect === 'postgres') {
            // Lock the row before reading `before`, so `moved` and the write see the same version.
            await tx.exec(sql`select id from "Establishment" where id = ${id} for update`);
          }
          const current = await tx.find(establishments, id);
          if (!current) throw badInput('Record not found');
          // Unless they were entered, the coordinates are the address's, so another address is
          // looked up again
          const addressMoved = ADDRESS_FIELDS.some(
            (field) => address[field] !== undefined && address[field] !== current[field]
          );
          const updated = await tx.update(
            establishments,
            id,
            {
              ...data,
              ...address,
              ...(addressMoved && { latitude: null, longitude: null }),
              ...entered,
              cuisineId: cuisine,
              neighborhoodId: neighborhood,
            },
            withTerms
          );
          return { before: current, establishment: updated, moved: addressMoved };
        })
      );
      // The form submits every field. A description edit mustn't start a second lookup with
      // the old locality while a cleared street is being looked up by neighborhood. Without an
      // old locality, saving again tries a failed lookup again.
      if (
        !moved &&
        !entered &&
        !establishment.streetAddress &&
        ADDRESS_FIELDS.some((field) => establishment[field]) &&
        establishment.title === before.title &&
        establishment.neighborhoodId === before.neighborhoodId
      ) {
        refreshPlacesMaps();
        return establishment;
      }
      const saved = await locate(establishment, before);
      refreshPlacesMaps();
      return saved;
    },

    async removeEstablishment(_, { ids }) {
      const removed = await removeRows(establishments, ids);
      if (removed) refreshPlacesMaps();
      return removed;
    },
  },
} satisfies Resolvers;

export default resolvers;
