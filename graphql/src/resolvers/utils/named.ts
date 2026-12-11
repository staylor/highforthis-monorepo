import type { Database } from 'remix/data-table';

import { normalizeName } from '#/database/search.ts';
import { uniqueSlug } from '#/database/slugs.ts';
import type { venues } from '#/database/tables.ts';
import { artists, newId } from '#/database/tables.ts';

import { badInput } from './helpers.ts';

interface Named {
  id: string;
  name: string;
  slug: string;
}

/**
 * The artists or the venues, to find by the names that post tags, a list of shows or a venue's
 * listings give them, and to add to. Each finds its record the same way: by its name, whatever the
 * case, accents or punctuation, so "Dinosaur Jr" is "Dinosaur Jr.", or else by its slug. Of two
 * with the name, the one spelled the same comes first, then the older.
 *
 * Load them once for all the names a save has, in the transaction that adds the new ones.
 * `strict` turns down a name more than one has instead, so an import never guesses.
 */
export async function namedRecords(
  database: Database,
  table: typeof artists | typeof venues,
  { strict = false } = {}
) {
  // Both tables have these columns, so they're read the same way
  const rows: Named[] = await database
    .query(table as typeof artists)
    .select('id', 'name', 'slug')
    .orderBy('createdAt', 'asc')
    .orderBy('id', 'asc')
    .all();
  const byName = Map.groupBy(rows, (row) => normalizeName(row.name));
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  // The IDs of the ones added, in the order they were
  const added: string[] = [];

  /** The one with this name, or else with it as its slug */
  function find(raw: string): Named | undefined {
    const name = raw.trim();
    const similar = byName.get(normalizeName(name)) ?? [];
    const same = similar.filter((row) => row.name.toLowerCase() === name.toLowerCase());
    const byExactSlug = !same.length ? bySlug.get(name) : undefined;
    const matches = same.length ? same : byExactSlug ? [byExactSlug] : similar;
    if (strict && matches.length > 1) {
      const kind = table === artists ? 'artist' : 'venue';
      const slugs = matches.map(({ slug }) => slug).join(', ');
      throw badInput(
        `More than one ${kind} is named ${name}. Use the slug of the one you mean instead: ${slugs}.`
      );
    }
    return matches[0];
  }

  async function add(name: string): Promise<Named> {
    const row = { id: newId(), name, slug: await uniqueSlug(database, table, name) };
    await database.create(table as typeof artists, row);
    byName.set(normalizeName(name), [row]);
    bySlug.set(row.slug, row);
    added.push(row.id);
    return row;
  }

  return {
    find,
    added,
    /** The IDs of the ones with these names, in the order given, each once, adding the new ones */
    async ids(names: readonly string[]): Promise<string[]> {
      const ids = new Set<string>();
      for (const name of names.map((value) => value.trim()).filter(Boolean)) {
        ids.add((find(name) ?? (await add(name))).id);
      }
      return [...ids];
    },
  };
}
