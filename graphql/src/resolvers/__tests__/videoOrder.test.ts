import { getTableColumns, getTableName } from 'remix/data-table';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import db from '#/database/db.ts';
import { videos, videoThumbnails } from '#/database/tables.ts';

import resolvers from '../Video.ts';

vi.mock('#/database/db.ts', async () => {
  const { createSqliteDatabase } = await import('remix/data-table/sqlite');
  return { default: createSqliteDatabase({ filename: ':memory:' }) };
});

describe('the order of videos', () => {
  beforeAll(async () => {
    for (const table of [videos, videoThumbnails]) {
      const columns = Object.keys(getTableColumns(table)).map((name) => `"${name}"`);
      await db.exec(`create table "${getTableName(table)}" (${columns}, primary key ("id"))`);
    }
  });

  afterAll(() => db.close());

  it("lists each year's newest video first, whichever end of its playlist that's at", async () => {
    const rows = [
      // This playlist has its newest video first
      { id: '2025-new', year: 2025, position: 0, publishedISO: '2025-04-15T12:00:00.000Z' },
      { id: '2025-old', year: 2025, position: 1, publishedISO: '2025-02-06T12:00:00.000Z' },
      // This one has it last, and was added to after the next year's
      { id: '2024-old', year: 2024, position: 0, publishedISO: '2024-02-03T12:00:00.000Z' },
      { id: '2024-new', year: 2024, position: 1, publishedISO: '2025-05-01T12:00:00.000Z' },
    ];
    for (const row of rows) {
      await db.create(videos, {
        ...row,
        dataId: row.id,
        slug: row.id,
        dataType: 'youtube',
        dataPlaylistId: `playlist-${row.year}`,
        publishedAt: new Date(row.publishedISO),
        title: row.id,
      });
    }

    const { edges } = await resolvers.Query.videos({}, { first: 10 });
    expect(edges.map(({ node }) => node.id)).toEqual([
      '2025-new',
      '2025-old',
      '2024-new',
      '2024-old',
    ]);
  });
});
