import {
  getTableColumns,
  getTableName,
  getTablePrimaryKey,
  type AnyTable,
  type Database,
} from 'remix/data-table';
import { createSqliteDatabase } from 'remix/data-table/sqlite';
import { beforeEach, describe, expect, it } from 'vitest';

import { artists, venues } from '#/database/tables.ts';

import { namedRecords } from '../named.ts';

let db: Database;

// Created in this order, so the first is the oldest
async function add(table: typeof artists | typeof venues, ...names: [string, string][]) {
  for (const [id, name] of names) {
    await db.create(table as typeof artists, { id, name, slug: id });
  }
}

/** The names of the artists there are, in alphabetical order */
const artistNames = async () => (await db.findMany(artists)).map(({ name }) => name).sort();

// An in-memory SQLite database, which runs the queries, with tables as tables.ts describes them
async function createTable(table: AnyTable) {
  const quote = (columns: readonly string[]) => columns.map((column) => `"${column}"`).join(', ');
  const columns = Object.keys(getTableColumns(table));
  const key = [getTablePrimaryKey(table)].flat();
  await db.exec(
    `create table "${getTableName(table)}" (${quote(columns)}, primary key (${quote(key)}))`
  );
}

describe('namedRecords', () => {
  beforeEach(async () => {
    db = createSqliteDatabase({ filename: ':memory:' });
    await createTable(artists);
    await createTable(venues);
    await add(
      artists,
      ['dinosaur-jr', 'Dinosaur Jr.'],
      ['sigur-ros', 'Sigur Rós'],
      ['the-national', 'The National']
    );
  });

  it("finds an artist whatever the name's case, accents or punctuation", async () => {
    const named = await namedRecords(db, artists);

    await expect(named.ids(['dinosaur jr', 'Sigur Ros', 'THE NATIONAL'])).resolves.toEqual([
      'dinosaur-jr',
      'sigur-ros',
      'the-national',
    ]);
    expect(named.added).toEqual([]);
  });

  // Letters outside a-z were dropped, so "MØ" was "M", and a tag of MØ went to the artist M
  it('tells apart names that differ in letters outside a-z', async () => {
    await add(artists, ['m', 'M'], ['ryuichi', 'Ryuichi']);
    const named = await namedRecords(db, artists);

    const ids = await named.ids(['MØ', 'Ryuichi 坂本', 'm']);

    expect(ids[2]).toBe('m');
    expect(named.added).toEqual(ids.slice(0, 2));
    await expect(artistNames()).resolves.toContain('MØ');
    await expect(artistNames()).resolves.toContain('Ryuichi 坂本');
  });

  it('adds the artists that are new, with a slug of their own, once each', async () => {
    const named = await namedRecords(db, artists);

    const ids = await named.ids(['Wednesday', ' The National ', 'wednesday', '', 'MJ Lenderman']);

    expect(ids).toHaveLength(3);
    expect(ids[1]).toBe('the-national');
    expect(named.added).toEqual([ids[0], ids[2]]);
    await expect(db.find(artists, ids[0])).resolves.toMatchObject({
      name: 'Wednesday',
      slug: 'wednesday',
    });
    await expect(artistNames()).resolves.toEqual([
      'Dinosaur Jr.',
      'MJ Lenderman',
      'Sigur Rós',
      'The National',
      'Wednesday',
    ]);
  });

  it('finds one by its slug when none has the name, even when another shares its normalized name', async () => {
    await add(artists, ['the-national-alt', 'The National!']);
    const named = await namedRecords(db, artists);

    await expect(named.ids(['sigur-ros'])).resolves.toEqual(['sigur-ros']);
    await expect(named.ids(['the-national-alt'])).resolves.toEqual(['the-national-alt']);
    expect(named.find('  Dinosaur Jr.  ')?.id).toBe('dinosaur-jr');
  });

  it('takes the one spelled the same over others with the name', async () => {
    await add(artists, ['dinosaur-jr-1', 'Dinosaur Jr']);
    const named = await namedRecords(db, artists);

    await expect(named.ids(['Dinosaur Jr.'])).resolves.toEqual(['dinosaur-jr']);
    await expect(named.ids(['Dinosaur Jr'])).resolves.toEqual(['dinosaur-jr-1']);
  });

  it('turns down a name more than one has, with a slug: reference for each', async () => {
    await add(venues, ['terminal-5', 'Terminal 5'], ['terminal-5-1', 'Terminal 5']);
    const named = await namedRecords(db, venues);

    await expect(named.ids(['terminal 5'])).rejects.toMatchObject({
      message:
        'More than one venue matches terminal 5. Use the slug of the one you mean: slug:terminal-5, slug:terminal-5-1.',
      extensions: { code: 'BAD_USER_INPUT' },
    });
    await expect(named.ids(['slug:terminal-5-1'])).resolves.toEqual(['terminal-5-1']);
    await expect(named.ids(['terminal-5'])).resolves.toEqual(['terminal-5']);
  });

  // A phone keyboard capitalizes the first letter, which mustn't turn the reference into a name
  it('reads a slug: reference however its prefix is capitalized or spaced', async () => {
    await add(artists, ['low', 'Low'], ['low-2', 'Low']);
    const named = await namedRecords(db, artists);

    await expect(named.ids(['Low'])).rejects.toThrow('slug:low, slug:low-2');
    await expect(named.ids(['Slug:low-2', 'SLUG: low', 'slug:low-2'])).resolves.toEqual([
      'low-2',
      'low',
    ]);
    expect(named.added).toEqual([]);
  });

  it('turns down a slug: reference to nothing, or to no one, without adding anyone', async () => {
    const named = await namedRecords(db, artists);

    await expect(named.ids(['Slug:   '])).rejects.toThrow('Missing artist slug after slug:.');
    await expect(named.ids(['slug:missing'])).rejects.toThrow('No artist has the slug missing.');
    // A slug is exact, so a differently capitalized one is someone else
    await expect(named.ids(['slug:Sigur-Ros'])).rejects.toThrow(
      'No artist has the slug Sigur-Ros.'
    );
    await expect(artistNames()).resolves.toHaveLength(3);
  });

  it('gives a name and a slug: reference to the same artist once', async () => {
    const named = await namedRecords(db, artists);

    await expect(named.ids(['slug:the-national', 'The National'])).resolves.toEqual([
      'the-national',
    ]);
  });
});
