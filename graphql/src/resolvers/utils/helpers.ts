import { GraphQLError } from 'graphql';
import {
  DataTableQueryError,
  inList,
  type AnyTable,
  type Database,
  type TableRow,
} from 'remix/data-table';
import type { z } from 'zod';

import db from '#/database/db.ts';

/** An error for something the request got wrong, which isn't the server's failure */
export const badInput = (message: string) =>
  new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });

/**
 * A mutation's input as its schema reads it. Input the schema turns down is answered with what's
 * wrong in each field.
 */
export function parseInput<TSchema extends z.ZodType>(
  schema: TSchema,
  input: unknown
): z.output<TSchema> {
  const result = schema.safeParse(input);
  if (result.success) {
    return result.data;
  }
  const problems = result.error.issues.map(({ path, message }) =>
    path.length ? `${path.join('.')}: ${message}` : message
  );
  throw badInput(`Invalid input (${problems.join('; ')})`);
}

/**
 * Each value once, in the order given. A join table's key is the two records it joins, and a user
 * has each role once, so saving a list that has a value twice would fail.
 */
export const unique = (values: readonly string[]) => [...new Set(values)];

/**
 * Updates a row by ID, answering `BAD_USER_INPUT` instead of a 500 database error when no row has
 * that ID.
 */
export async function updateRow<TResult>(update: () => Promise<TResult>): Promise<TResult> {
  try {
    return await update();
  } catch (error) {
    if (error instanceof DataTableQueryError && /failed to find row/i.test(error.message)) {
      throw badInput('Record not found');
    }
    throw error;
  }
}

/**
 * Deletes the rows of a table that have these IDs. A failure is the server's, which the error
 * formatter logs and answers with a plain message.
 */
export async function removeRows(table: AnyTable, ids: readonly string[]): Promise<true> {
  await db.deleteMany(table, { where: inList('id', ids) });
  return true;
}

/**
 * Saves a record's list in a join table: a row for each value, once, numbered from 0 in
 * `position` in the order given. `owner` is the record's key in the join table, as
 * `{ postId: id }`, and `key` the column the values go in.
 */
export async function addList<TTable extends AnyTable>(
  database: Database,
  table: TTable,
  owner: Partial<TableRow<TTable>>,
  key: keyof TableRow<TTable> & string,
  values: readonly string[]
) {
  const rows = unique(values).map((value, position) => ({ ...owner, [key]: value, position }));
  if (rows.length) {
    await database.createMany(table, rows as Partial<TableRow<TTable>>[]);
  }
}

/** Saves a record's list in a join table in place of the list it had, as `addList` saves one */
export async function replaceList<TTable extends AnyTable>(
  database: Database,
  table: TTable,
  owner: Partial<TableRow<TTable>>,
  key: keyof TableRow<TTable> & string,
  values: readonly string[]
) {
  await database.deleteMany(table, {
    where: owner as Parameters<Database['deleteMany']>[1]['where'],
  });
  await addList(database, table, owner, key, values);
}

/**
 * The records on the other side of a join table, in the join table's order: from the joins a
 * record's query included, or from `query` when it didn't include them. A join's foreign key
 * means it has its record, which a loaded relation types as possibly missing.
 */
export function resolveJoin<TJoin, TKey extends keyof TJoin>(
  included: TJoin[] | undefined,
  key: TKey,
  query: () => Promise<TJoin[]>
): NonNullable<TJoin[TKey]>[] | Promise<NonNullable<TJoin[TKey]>[]> {
  const records = (joins: TJoin[]) =>
    joins
      .map((join) => join[key])
      .filter((record): record is NonNullable<TJoin[TKey]> => record !== null);
  return included ? records(included) : query().then(records);
}

/** Resolves an abstract type from a record's `type`, or `fallback` for one `typeMap` doesn't name */
export function resolveType<const TName extends string>(
  typeMap: Record<string, TName>,
  fallback: TName
): (record: { type?: string | null }) => TName;
export function resolveType<const TName extends string>(
  typeMap: Record<string, TName>
): (record: { type?: string | null }) => TName | null;
export function resolveType<const TName extends string>(
  typeMap: Record<string, TName>,
  fallback?: TName
) {
  return (record: { type?: string | null }) => typeMap[record.type ?? ''] ?? fallback ?? null;
}

/** Resolves a date as milliseconds since the epoch */
export function timestampResolver<TField extends string>(field: TField) {
  return (record: Record<TField, Date>) => new Date(record[field]).getTime();
}
