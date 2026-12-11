import { request } from '@playwright/test';

import { credentials, graphqlUrl } from './env.ts';

/** Sign in once before the workers start. Worker fixtures inherit this run's API session. */
export default async function globalSetup() {
  const api = await request.newContext({ baseURL: graphqlUrl });
  try {
    const response = await api.post('/auth', { data: credentials() });
    const { token, error } = await response.json();
    if (!response.ok() || typeof token !== 'string' || !token) {
      throw new Error(`Could not sign the test admin into GraphQL: ${error ?? response.status()}.`);
    }
    process.env.E2E_GRAPHQL_TOKEN = token;
  } finally {
    await api.dispose();
  }
}
