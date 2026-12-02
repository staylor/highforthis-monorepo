/**
 * Loads rows by a unique column, asking for the values of one tick in one query, as Prisma batched
 * the findUnique calls of a tick. Resolvers that each load one row, such as a post's images or the
 * Apple Music data of a show's artists, then share a query. A source that takes only so many values
 * at once gets a query for each `maxBatchSize` of them.
 */
export function batchBy<TRow, TColumn extends keyof TRow & string>(
  column: TColumn,
  load: (values: string[]) => Promise<TRow[]>,
  maxBatchSize = Infinity
) {
  type Requests = Map<string, PromiseWithResolvers<TRow | null>>;
  // every value asked for this tick, so each loads once however many queries the tick takes
  let tick: Requests | undefined;

  async function run(requests: Requests) {
    try {
      const rows = new Map(
        (await load([...requests.keys()])).map((row) => [String(row[column]), row])
      );
      for (const [value, request] of requests) {
        request.resolve(rows.get(value) ?? null);
      }
    } catch (error) {
      for (const request of requests.values()) {
        request.reject(error);
      }
    }
  }

  return (value: string): Promise<TRow | null> => {
    if (!tick) {
      const requests: Requests = new Map();
      tick = requests;
      process.nextTick(() => {
        tick = undefined;
        const asked = [...requests];
        for (let start = 0; start < asked.length; start += maxBatchSize) {
          run(new Map(asked.slice(start, start + maxBatchSize)));
        }
      });
    }
    let request = tick.get(value);
    if (!request) {
      request = Promise.withResolvers<TRow | null>();
      tick.set(value, request);
    }
    return request.promise;
  };
}
