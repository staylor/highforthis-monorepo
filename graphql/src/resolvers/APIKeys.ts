import env from '#/env';
import type { Resolvers } from '#types/graphql';

const resolvers = {
  Query: {
    // Public: only keys meant for browsers belong here
    apiKeys() {
      return {
        googleMaps: env.GOOGLE_MAPS_BROWSER_API_KEY,
      };
    },
  },
} satisfies Resolvers;

export default resolvers;
