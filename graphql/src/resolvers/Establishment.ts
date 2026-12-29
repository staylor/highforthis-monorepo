import type { TableRow } from 'remix/data-table';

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
import type { Resolvers } from '#types/graphql.ts';

import { formatAddress } from './utils/address.ts';
import { parseConnection } from './utils/collection.ts';
import { badInput, parseInput, removeRows, updateRow } from './utils/helpers.ts';
import { termResolvers } from './utils/terms.ts';
import { createEstablishmentSchema, updateEstablishmentSchema } from './validations.ts';

/** A restaurant or a bar, with its cuisine and neighborhood, which every query here loads */
export type EstablishmentSource = TableRow<typeof establishments> & {
  cuisine: Loaded<typeof establishmentCuisine>;
  neighborhood: Loaded<typeof establishmentNeighborhood>;
};

const withTerms = {
  with: { cuisine: establishmentCuisine, neighborhood: establishmentNeighborhood },
};

const cuisineTerms = termResolvers(cuisines, 'cuisineId', 'cuisine');
const neighborhoodTerms = termResolvers(neighborhoods, 'neighborhoodId', 'neighborhood');

/**
 * An establishment that was just saved, with its coordinates and whichever parts of its address were
 * left empty, when it has no coordinates yet and Google can find it
 */
async function locate(establishment: EstablishmentSource): Promise<EstablishmentSource> {
  if (establishment.latitude !== null && establishment.longitude !== null) return establishment;
  const location = await geocodePlace({
    ...establishment,
    name: establishment.title,
    neighborhood: establishment.neighborhood?.name,
  });
  return location
    ? db.update(establishments, establishment.id, location, withTerms)
    : establishment;
}

const resolvers = {
  Establishment: {
    address: formatAddress,
  },
  Query: {
    cuisines: (_, args) => cuisineTerms.list(args),
    cuisine: (_, { id }) => cuisineTerms.find(id),
    neighborhoods: (_, args) => neighborhoodTerms.list(args),
    neighborhood: (_, { id }) => neighborhoodTerms.find(id),

    async establishments(_, { search, type, ...connectionArgs }) {
      let query = db.query(establishments);
      if (search) {
        query = query.where(anyContaining(search, ['title', 'slug', 'streetAddress', 'city']));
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
      const { cuisine, neighborhood, ...data } = parseInput(createEstablishmentSchema, input);
      const id = newId();
      await db.transaction(async (tx) => {
        const slug = await uniqueSlug(tx, establishments, data.title);
        await tx.create(establishments, {
          ...data,
          id,
          slug,
          cuisineId: cuisine,
          neighborhoodId: neighborhood,
        });
      });
      const establishment = await db.find(establishments, id, withTerms);
      return establishment && locate(establishment);
    },

    async updateEstablishment(_, { id, input }) {
      const { cuisine, neighborhood, ...data } = parseInput(updateEstablishmentSchema, input);
      const before = await db.find(establishments, id);
      if (!before) throw badInput('Record not found');
      // The coordinates are the address's, so another address is looked up again
      const moved = ADDRESS_FIELDS.some(
        (field) => data[field] !== undefined && (data[field] || null) !== before[field]
      );
      const establishment = await updateRow(() =>
        db.update(
          establishments,
          id,
          {
            ...data,
            ...(moved && { latitude: null, longitude: null }),
            cuisineId: cuisine,
            neighborhoodId: neighborhood,
          },
          withTerms
        )
      );
      return locate(establishment);
    },

    removeEstablishment: (_, { ids }) => removeRows(establishments, ids),
  },
} satisfies Resolvers;

export default resolvers;
