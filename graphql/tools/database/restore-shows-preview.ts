import type { Database } from 'remix/data-table';
import { z } from 'zod';

import { mapPreviews } from '#/database/tables.ts';

const preview = z.object({
  drawing: z.string(),
  path: z.string(),
  updatedAt: z.string().transform((date) => new Date(date)),
});
const change = z.object({ previous: preview.nullable(), seeded: preview });

/** Restore the original grace period too, but only while this run's exact row is still there. */
export async function restoreShowsPreview(db: Database, input: string) {
  const { previous, seeded } = change.parse(JSON.parse(input));
  const where = { id: 'shows', ...seeded };
  if (previous) {
    await db.updateMany(mapPreviews, previous, { where, touch: false });
  } else {
    await db.deleteMany(mapPreviews, { where });
  }
}
