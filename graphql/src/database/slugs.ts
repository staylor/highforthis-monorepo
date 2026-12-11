import type { AnyTable, Database } from 'remix/data-table';
import slugifyUtil from 'slugify';

// A name with no letters or digits, like the band !!!, has nothing to make a slug from
const EMPTY_SLUG = 'untitled';

/** The name in lowercase letters and digits, with hyphens between its words */
export function slugify(value: string): string {
  return slugifyUtil(value, { lower: true, strict: true }) || EMPTY_SLUG;
}

/** A slug for the name that no row of the table has yet: the name's, or it with a number */
export async function uniqueSlug(database: Database, table: AnyTable, name: string) {
  const slugified = slugify(name);
  let slug = slugified;
  for (let i = 1; (await database.count(table, { where: { slug } })) > 0; i += 1) {
    slug = `${slugified}-${i}`;
  }
  return slug;
}
