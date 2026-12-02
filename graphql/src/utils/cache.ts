const entries = new Map<string, { expires: number; value: Promise<unknown> }>();

// Memoizes a load for ttlMs. Failures aren't cached, so the next request retries.
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = entries.get(key);
  if (hit && hit.expires > now) {
    return hit.value as Promise<T>;
  }

  const value = load();
  entries.set(key, { expires: now + ttlMs, value });
  value.catch(() => {
    if (entries.get(key)?.value === value) {
      entries.delete(key);
    }
  });
  return value;
}
