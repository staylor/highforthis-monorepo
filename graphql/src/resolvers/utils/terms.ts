import { inList } from 'remix/data-table';

import db from '#/database/db.ts';
import { anyContaining } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import { type cuisines, newId, establishments, type neighborhoods } from '#/database/tables.ts';

import { createTermSchema, updateTermSchema } from '../validations.ts';

import { parseConnection } from './collection.ts';
import { badInput, parseInput, removeRows, updateRow } from './helpers.ts';

interface ListArgs {
  first?: number | null;
  after?: string | null;
  search?: string | null;
}

/**
 * What the cuisines' and the neighborhoods' resolvers do: each is a list of names to pick from for
 * an establishment, which has the one picked in `column`.
 */
export function termResolvers(
  table: typeof cuisines | typeof neighborhoods,
  column: 'cuisineId' | 'neighborhoodId',
  kind: string
) {
  // Both tables have the same columns, so they're read and written the same way
  const terms = table as typeof cuisines;
  return {
    list({ search, ...connectionArgs }: ListArgs) {
      let query = db.query(terms);
      if (search) {
        query = query.where(anyContaining(search, ['name', 'slug']));
      }
      return parseConnection(
        query,
        query.orderBy('name', 'asc').orderBy('id', 'asc'),
        connectionArgs
      );
    },

    find: (id: string) => db.find(terms, id),

    async create(input: unknown) {
      const { name } = parseInput(createTermSchema, input);
      const id = newId();
      await db.transaction(async (tx) => {
        await tx.create(terms, { id, name, slug: await uniqueSlug(tx, terms, name) });
      });
      return db.find(terms, id);
    },

    update(id: string, input: unknown) {
      const data = parseInput(updateTermSchema, input);
      return updateRow(() => db.update(terms, id, data));
    },

    async remove(ids: string[]) {
      if (ids.length && (await db.count(establishments, { where: inList(column, ids) }))) {
        throw badInput(
          `A ${kind} that a restaurant or bar has can't be deleted. Pick another for it, or clear it, first.`
        );
      }
      return removeRows(terms, ids);
    },
  };
}
