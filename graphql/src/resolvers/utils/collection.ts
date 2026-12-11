import { badInput } from './helpers.ts';

function base64(i: string) {
  return Buffer.from(i, 'utf8').toString('base64');
}

function unbase64(i: string) {
  return Buffer.from(i, 'base64').toString('utf8');
}

const PREFIX = 'arrayconnection:';
const CURSOR = /^arrayconnection:(\d{1,9})$/;

function cursorToOffset(cursor: string) {
  const [, offset] = CURSOR.exec(unbase64(cursor)) ?? [];
  // Cursors come from a connection's edges, so any other is the request's mistake
  if (offset === undefined) {
    throw badInput('Invalid cursor');
  }
  return Number(offset);
}

function offsetToCursor(offset: number) {
  return base64(PREFIX + offset);
}

/** How much of a list to answer: the first or the last so many, between cursors */
interface ConnectionArgs {
  first?: number | null;
  after?: string | null;
  last?: number | null;
  before?: string | null;
}

/** The records a connection counts, as a query of them does */
interface Counted {
  count(): PromiseLike<number>;
}

/** The records in the order a connection lists them, as a query of them does */
interface Ordered<TNode> {
  offset(skip: number): { limit(take: number): { all(): PromiseLike<TNode[]> } };
}

/** A page of records, as the `...Connection` types answer it */
export interface Connection<TNode> {
  count: number;
  edges: { cursor: string; node: TNode }[];
  pageInfo: {
    endCursor: string | null;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  };
}

/**
 * A page of the records a query finds: `records` counts them, and `ordered`, the same query in
 * order, has the page read from it. Without a page size, a page has the first 10.
 */
export async function parseConnection<TNode>(
  records: Counted,
  ordered: Ordered<TNode>,
  connectionArgs: ConnectionArgs
): Promise<Connection<TNode>> {
  const { after = null, before = null, last = null } = connectionArgs;
  const first = connectionArgs.first ?? (last === null ? 10 : null);
  const lower = after === null ? 0 : cursorToOffset(after) + 1;
  const upper = before === null ? Infinity : cursorToOffset(before);
  const read = async (skip: number, take: number) =>
    take > 0 ? ordered.offset(skip).limit(take).all() : [];

  let count: number;
  let items: TNode[];
  let offset = lower;
  if (first === null) {
    // A cursor from an older page can be past the end after records are deleted.
    count = await records.count();
    const end = Math.min(upper, count);
    offset = Math.max(lower, end - last!);
    items = await read(offset, end - offset);
  } else {
    // The first rows between the cursors can load while the database counts.
    [count, items] = await Promise.all([
      records.count(),
      read(lower, Math.min(first, upper - lower)),
    ]);
    if (last !== null && items.length > last) {
      // A request with both sizes takes the last of the first rows.
      const drop = items.length - last;
      offset += drop;
      items = items.slice(drop);
    }
  }

  const edges = items.map((node, index) => ({ cursor: offsetToCursor(offset + index), node }));

  return {
    count,
    edges,
    pageInfo: {
      endCursor: edges.at(-1)?.cursor ?? null,
      hasPreviousPage: offset > lower,
      hasNextPage: first !== null && lower + first < Math.min(count, upper),
    },
  };
}

export const emptyConnection = (): Connection<never> => ({
  count: 0,
  edges: [],
  pageInfo: {
    endCursor: null,
    hasPreviousPage: false,
    hasNextPage: false,
  },
});
