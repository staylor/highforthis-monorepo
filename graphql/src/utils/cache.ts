const MAX_CACHED_ENTRIES = 500;
const MAX_REFRESHED_ENTRIES = 2_000;

const entries = new Map<string, { expires: number; value: Promise<unknown> }>();

function pruneEntries(now: number, maxEntries: number) {
  if (entries.size < maxEntries) {
    return;
  }
  for (const [key, entry] of entries) {
    if (entry.expires <= now) {
      entries.delete(key);
    }
  }
  while (entries.size >= maxEntries) {
    const oldest = entries.keys().next();
    if (oldest.done) break;
    entries.delete(oldest.value);
  }
}

// Memoizes a load for ttlMs. Failures aren't cached, so the next request retries.
export function cached<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
  maxEntries = MAX_CACHED_ENTRIES
): Promise<T> {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) {
    // Refresh recency so hot entries stay when evicting oldest keys.
    entries.delete(key);
    entries.set(key, hit);
    return hit.value as Promise<T>;
  }
  if (hit) {
    entries.delete(key);
  }
  pruneEntries(now, maxEntries);

  const value = load();
  entries.set(key, { expires: now + ttlMs, value });
  value.catch(() => {
    if (entries.get(key)?.value === value) {
      entries.delete(key);
    }
  });
  return value;
}

interface Kept {
  // the last value the load gave, in an object so that a null it gave counts as a value
  loaded?: { value: unknown };
  // when the value is due a reload, or after a load failed, when it may be tried again
  reloadAt: number;
  loading?: Promise<unknown>;
  failure?: unknown;
}

const kept = new Map<string, Kept>();

function pruneKept(maxEntries: number) {
  while (kept.size >= maxEntries) {
    // Drop the least-recently-used entry that isn't currently loading, or the oldest overall.
    let candidate: string | undefined;
    for (const [key, entry] of kept) {
      if (!entry.loading) {
        candidate = key;
        break;
      }
    }
    const oldest = candidate ?? kept.keys().next().value;
    if (oldest === undefined) break;
    kept.delete(oldest);
  }
}

/** Keeps what a load gives, and sets when the next is due: after ttlMs, or retryMs if it failed. */
async function settle(entry: Kept, loading: Promise<unknown>, ttlMs: number, retryMs: number) {
  try {
    entry.loaded = { value: await loading };
    entry.failure = undefined;
    entry.reloadAt = Date.now() + ttlMs;
  } catch (error) {
    entry.failure = error;
    entry.reloadAt = Date.now() + retryMs;
  }
  entry.loading = undefined;
}

/**
 * Memoizes a load like `cached`, for data a page shouldn't wait for twice or lose to an outage.
 * Once a key has loaded, its value is the answer from then on: past ttlMs it reloads in the
 * background, and a reload that fails leaves the value in place. Only a key that has never loaded
 * waits for its load, and rejects when that fails. A load that failed isn't tried again for retryMs.
 */
export function refreshed<T>(
  key: string,
  {
    ttlMs,
    retryMs,
    maxEntries = MAX_REFRESHED_ENTRIES,
  }: { ttlMs: number; retryMs: number; maxEntries?: number },
  load: () => Promise<T>
): Promise<T> {
  let entry = kept.get(key);
  if (entry) {
    kept.delete(key);
    kept.set(key, entry);
  } else {
    pruneKept(maxEntries);
    entry = { reloadAt: 0 };
    kept.set(key, entry);
  }
  const current = entry;
  if (!current.loading && Date.now() >= current.reloadAt) {
    current.loading = load();
    void settle(current, current.loading, ttlMs, retryMs);
  }
  if (current.loaded) {
    return Promise.resolve(current.loaded.value as T);
  }
  return (current.loading as Promise<T> | undefined) ?? Promise.reject(current.failure);
}
