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
  upcoming: async ({ graphql: _graphql }, use) => {
    const venues = JSON.parse(process.env.E2E_UPCOMING_VENUES || '[]') as string[];
    if (venues.length === 0) {
      throw new Error('Missing upcoming shows from Playwright global setup.');
    }
    await use({ venues });
  },
});
