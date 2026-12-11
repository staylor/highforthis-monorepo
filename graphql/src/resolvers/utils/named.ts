import type { Database } from 'remix/data-table';

import { normalizeName } from '#/database/search.ts';
import { slugify } from '#/database/slugs.ts';
import type { venues } from '#/database/tables.ts';
import { artists, newId } from '#/database/tables.ts';

import { badInput } from './helpers.ts';

interface Named {
  id: string;
  name: string;
  slug: string;
}

/**
 * The slug in an explicit `slug:<slug>` reference, or undefined for a name. The prefix is matched
 * however a keyboard capitalized it, so `Slug:low-2` can't become a new artist named that.
 */
function explicitSlug(name: string) {
  return /^slug:/i.test(name) ? name.slice(5).trim() : undefined;
}

/**
 * The artists or the venues, to find by the names that post tags, a list of shows or a venue's
 * listings give them, and to add to. Each finds its record the same way: by its name, whatever the
 * case, accents or punctuation, so "Dinosaur Jr" is "Dinosaur Jr.", or else by its slug. The one
 * spelled the same wins over others with the name. A name that still fits more than one is turned
 * down, never guessed at, with a `slug:<slug>` reference for each, which picks exactly that one.
 *
 * Load them once for all the names a save has, in the transaction that adds the new ones.
 */
export async function namedRecords(database: Database, table: typeof artists | typeof venues) {
  const kind = table === artists ? 'artist' : 'venue';
  // Both tables have these columns, so they're read the same way
  const rows: Named[] = await database
    .query(table as typeof artists)
    .select('id', 'name', 'slug')
    .all();
  const byName = Map.groupBy(rows, (row) => normalizeName(row.name));
  const bySlug = new Map(rows.map((row) => [row.slug, row]));
  // The IDs of the ones added, in the order they were
  const added: string[] = [];

  /** The one a `slug:` reference picks, or the one with this name, or else with it as its slug */
  function find(raw: string): Named | undefined {
    const name = raw.trim();
    const explicit = explicitSlug(name);
    if (explicit !== undefined) {
      if (!explicit) {
        throw badInput(`Missing ${kind} slug after slug:.`);
      }
      const row = bySlug.get(explicit);
      if (!row) {
        throw badInput(`No ${kind} has the slug ${explicit}.`);
      }
      return row;
    }
    const similar = byName.get(normalizeName(name)) ?? [];
    const same = similar.filter((row) => row.name.toLowerCase() === name.toLowerCase());
    const byExactSlug = !same.length ? bySlug.get(name) : undefined;
    const matches = same.length ? same : byExactSlug ? [byExactSlug] : similar;
    if (matches.length > 1) {
      const choices = matches
        .map(({ slug }) => `slug:${slug}`)
        .sort()
        .join(', ');
      throw badInput(
        `More than one ${kind} matches ${name}. Use the slug of the one you mean: ${choices}.`
      );
    }
    return matches[0];
  }

  function nextSlug(name: string): string {
    const base = slugify(name);
    let slug = base;
    for (let i = 1; bySlug.has(slug); i += 1) {
      slug = `${base}-${i}`;
    }
    return slug;
  }

  async function add(name: string): Promise<Named> {
    const row = { id: newId(), name, slug: nextSlug(name) };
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
