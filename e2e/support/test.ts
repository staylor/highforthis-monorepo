import { randomBytes } from 'node:crypto';

import { test as base } from '@playwright/test';

import { graphqlUrl } from './env.ts';
import { GraphQL } from './graphql.ts';

export { expect } from '@playwright/test';

/** Everything the tests create is named with this, so leftovers can be found and removed. */
export const E2E_PREFIX = '[e2e] ';

export const test = base.extend<
  {
    /**
     * Starts the title or name of everything a test creates. Whatever matches is removed after
     * the test, however it ends.
     */
    prefix: string;
    /** Shows this month at venues in two parts of the country, which the seed has none of. */
    upcoming: { venues: string[] };
  },
  { graphql: GraphQL }
>({
  graphql: [
    async ({ playwright }, use) => {
      const request = await playwright.request.newContext({ baseURL: graphqlUrl });
      const token = process.env.E2E_GRAPHQL_TOKEN;
      if (!token) throw new Error('Missing GraphQL session from Playwright global setup.');
      try {
        await use(new GraphQL(request, token));
      } finally {
        await request.dispose();
      }
    },
    { scope: 'worker' },
  ],
  prefix: async ({ graphql }, use) => {
    const prefix = `${E2E_PREFIX}${randomBytes(4).toString('hex')}`;
    await use(prefix);
    await graphql.removeMatching(prefix);
  },
  upcoming: async ({ graphql, prefix }, use) => {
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
    await use({ venues });
  },
});
