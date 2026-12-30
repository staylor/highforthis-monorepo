import { createSqliteDatabase } from 'remix/data-table/sqlite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { mapPreviews } from '#/database/tables.ts';

import { restoreShowsPreview } from './restore-shows-preview.ts';

describe('local map preview teardown', () => {
  const db = createSqliteDatabase({ filename: ':memory:' });
  const previous = {
    id: 'shows',
    drawing: 'original',
    path: 'maps/shows/original',
    updatedAt: new Date('2026-01-01T10:00:00Z'),
  };

  beforeAll(async () => {
    await db.exec(
      'create table "MapPreview" (id text primary key, drawing text, path text, "updatedAt" text)'
    );
  });
  beforeEach(async () => {
    await db.exec('delete from "MapPreview"');
    await db.create(mapPreviews, {
      id: 'shows',
      drawing: 'test',
      path: 'maps/shows/test',
      updatedAt: new Date(),
    });
  });
  afterAll(() => db.close());

  it('restores a pre-existing preview with its original timestamp', async () => {
    const seeded = await db.find(mapPreviews, 'shows');
    await restoreShowsPreview(db, JSON.stringify({ previous, seeded }));
    await expect(db.find(mapPreviews, 'shows')).resolves.toEqual(previous);
  });

  it('removes the test row when it was the first preview', async () => {
    const seeded = await db.find(mapPreviews, 'shows');
    await restoreShowsPreview(db, JSON.stringify({ previous: null, seeded }));
    await expect(db.find(mapPreviews, 'shows')).resolves.toBeNull();
  });

  it('leaves even the same drawing alone if it was published again', async () => {
    const seeded = await db.find(mapPreviews, 'shows');
    const updatedAt = new Date('2026-12-31T12:30:00Z');
    await db.updateMany(mapPreviews, { updatedAt }, { where: { id: 'shows' }, touch: false });
    for (const original of [previous, null]) {
      await restoreShowsPreview(db, JSON.stringify({ previous: original, seeded }));
      await expect(db.find(mapPreviews, 'shows')).resolves.toEqual({ ...seeded, updatedAt });
    }
  });
});
