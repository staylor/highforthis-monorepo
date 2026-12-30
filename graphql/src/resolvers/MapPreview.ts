import type { SiteMapId } from '@highforthis/shared/shows-map';

import db from '#/database/db.ts';
import { mapPreviews } from '#/database/tables.ts';
import { SiteMap, type Resolvers } from '#types/graphql.ts';

const MAP_ID: Record<SiteMap, SiteMapId> = {
  [SiteMap.Shows]: 'shows',
  [SiteMap.Places]: 'places/all',
  [SiteMap.PlacesEats]: 'places/eats',
  [SiteMap.PlacesDrinks]: 'places/drinks',
};

const resolvers = {
  Query: {
    async mapPreview(_, { map }) {
      const preview = await db.find(mapPreviews, MAP_ID[map]);
      // An empty map retains only the date from which its old pictures can be removed.
      return preview?.path ? preview : null;
    },
  },
} satisfies Resolvers;

export default resolvers;
