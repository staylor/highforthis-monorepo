import { randomBytes } from 'node:crypto';

import { request } from '@playwright/test';

import { credentials, databaseUrl, graphqlUrl } from './env.ts';
import { GraphQL } from './graphql.ts';
import { seedMapPreview } from './map-preview.ts';

const UPCOMING_PREFIX = '[e2e-upcoming] ';

/**
 * Sign in once before the workers start, and seed one shared pair of upcoming shows with a
 * matching `MapPreview` row so parallel map tests don't invalidate each other's preview hash.
 * Uses a prefix distinct from `E2E_PREFIX` so `auth.setup.ts`'s leftover cleanup leaves them.
 */
export default async function globalSetup() {
  const api = await request.newContext({ baseURL: graphqlUrl });
  const prefix = `${UPCOMING_PREFIX}${randomBytes(4).toString('hex')}`;
  const database = databaseUrl();
  let graphql: GraphQL | undefined;
  try {
    const response = await api.post('/auth', { data: credentials() });
    const { token, error } = await response.json();
    if (!response.ok() || typeof token !== 'string' || !token) {
      throw new Error(`Could not sign the test admin into GraphQL: ${error ?? response.status()}.`);
    }
    process.env.E2E_GRAPHQL_TOKEN = token;
    graphql = new GraphQL(api, token);
    await graphql.removeMatching(UPCOMING_PREFIX);

    const artist = await graphql.createArtist(`${prefix} Band`);
    // It's in the first month of the calendar wherever the tests run, and whenever
    const localDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const places = [
      { city: 'New York', state: 'NY', coordinates: { latitude: 40.72, longitude: -73.99 } },
      { city: 'Las Vegas', state: 'NV', coordinates: { latitude: 36.12, longitude: -115.16 } },
    ];
    const venues: string[] = [];
    for (const place of places) {
      const { id, name } = await graphql.createVenue(`${prefix} ${place.city} Hall`, place);
      await graphql.createShow({ artists: [artist.id], venue: id, schedule: { localDate } });
      venues.push(name);
    }
    process.env.E2E_UPCOMING_VENUES = JSON.stringify(venues);
    const restorePreview = database && seedMapPreview(database);

    return async () => {
      try {
        const teardownApi = await request.newContext({ baseURL: graphqlUrl });
        try {
          await new GraphQL(teardownApi, token).removeMatching(prefix);
        } finally {
          await teardownApi.dispose();
        }
      } finally {
        if (restorePreview) restorePreview();
      }
    };
  } catch (error) {
    if (graphql) await graphql.removeMatching(prefix).catch(() => {});
    throw error;
  } finally {
    await api.dispose();
  }
}
