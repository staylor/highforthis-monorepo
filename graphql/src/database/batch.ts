type Requests<TValue> = Map<string, PromiseWithResolvers<TValue>>;

/**
 * Collects what one tick asks for, each key once however many ask for it, and hands the tick's
 * requests to `answer` when the tick is over.
 */
function eachTick<TValue>(answer: (requests: Requests<TValue>) => void) {
  // every key asked for this tick
  let tick: Requests<TValue> | undefined;

  return (key: string): Promise<TValue> => {
    if (!tick) {
      const requests: Requests<TValue> = new Map();
      tick = requests;
      process.nextTick(() => {
        tick = undefined;
        answer(requests);
      });
    }
    let request = tick.get(key);
    if (!request) {
      request = Promise.withResolvers<TValue>();
      tick.set(key, request);
    }
    return request.promise;
  };
}

/**
 * Loads rows by a unique column, asking for the values of one tick in one query. Resolvers that each load one row, such as a post's images or the
 * Apple Music data of a show's artists, then share a query. A source that takes only so many values
 * at once gets a query for each `maxBatchSize` of them.
 */
export function batchBy<TRow>(
  column: keyof NoInfer<TRow> & string,
  load: (values: string[]) => Promise<TRow[]>,
  maxBatchSize = Infinity
) {
  async function run(requests: Requests<TRow | null>) {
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

  // each value loads once however many queries the tick takes
  return eachTick<TRow | null>((requests) => {
    const asked = [...requests];
    for (let start = 0; start < asked.length; start += maxBatchSize) {
      run(new Map(asked.slice(start, start + maxBatchSize)));
    }
  });
}

/** Loads the rows matching each value of a foreign-key column, in one query for a tick */
export function batchManyBy<TRow>(
  column: keyof NoInfer<TRow> & string,
  load: (values: string[]) => Promise<TRow[]>
) {
  const grouped = batchBy('key', async (values: string[]) => {
    const byKey = Map.groupBy(await load(values), (row) => String(row[column]));
    return Array.from(byKey, ([key, rows]) => ({ key, rows }));
  });
  return async (value: string): Promise<TRow[]> => (await grouped(value))?.rows ?? [];
}

/**
 * Looks up once what the callers of one tick each ask for. A query's fields start together, and a
 * page's can start with the same lookup: an artist's page asks for the shows to come and for the
 * ones attended, and both begin with which shows the artist is in. Each key is loaded once a tick,
 * and its callers share the answer, so none of them may change it.
 */
export function oncePerTick<TValue>(load: (key: string) => Promise<TValue>) {
  async function run(key: string, request: PromiseWithResolvers<TValue>) {
    try {
      request.resolve(await load(key));
    } catch (error) {
      request.reject(error);
    }
  }

  return eachTick<TValue>((requests) => {
    for (const [key, request] of requests) {
      run(key, request);
    }
  });
}
