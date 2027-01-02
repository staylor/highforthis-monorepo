// Queries OpenObserve's search API from the server with the credentials the telemetry exporters
// use, so they never reach the browser.

/**
 * How many days OpenObserve keeps, which is as far back as the dashboard can look:
 * ZO_COMPACT_DATA_RETENTION_DAYS in observability/Dockerfile. It deletes whole UTC days once
 * they're entirely older than this, so the last three New York days are always complete.
 */
export const RETENTION_DAYS = 3;

interface OpenObserveConfig {
  url: string;
  organization: string;
  authorization: string;
}

export function openObserveConfig(env = process.env): OpenObserveConfig | null {
  const { OPENOBSERVE_URL: url, OPENOBSERVE_USER: user, OPENOBSERVE_PASSWORD: password } = env;
  if (!url || !user || !password) {
    return null;
  }

  return {
    url: url.replace(/\/$/, ''),
    organization: env.OPENOBSERVE_ORG || 'default',
    authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`,
  };
}

export async function search<T>(
  config: OpenObserveConfig,
  sql: string,
  {
    start,
    end,
    size = 1000,
    type = 'logs',
  }: {
    start: Date;
    end: Date;
    size?: number;
    // Logs and traces have separate streams, which can share a name, such as "default"
    type?: 'logs' | 'traces' | 'metrics';
  }
): Promise<T[]> {
  // OpenObserve caches the results of histogram searches. Once retention has deleted every bucket
  // of a cached result, v0.91.3 searches from time 0 instead and answers 400 "[file_list] invalid
  // time range" for as long as that result overlaps the search, so these skip the cache.
  const params = new URLSearchParams({ type, use_cache: 'false' });
  const response = await fetch(`${config.url}/api/${config.organization}/_search?${params}`, {
    method: 'POST',
    headers: { Authorization: config.authorization, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // OpenObserve takes microseconds
      query: {
        sql,
        start_time: start.getTime() * 1000,
        end_time: end.getTime() * 1000,
        from: 0,
        size,
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`OpenObserve search failed with ${response.status}: ${await response.text()}`);
  }

  const body = (await response.json()) as { hits?: T[] };
  return body.hits ?? [];
}
