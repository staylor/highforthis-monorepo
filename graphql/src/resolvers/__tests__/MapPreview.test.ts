import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mapPreviews } from '#/database/tables.ts';
import { SiteMap } from '#types/graphql.ts';

import resolvers from '../MapPreview.ts';

const find = vi.hoisted(() => vi.fn());
vi.mock('#/database/db.ts', () => ({ default: { find } }));

describe('MapPreview resolver', () => {
  beforeEach(() => {
    find.mockReset();
  });

  it('hides an empty map waiting for its old pictures to be removed', async () => {
    find.mockResolvedValue({ id: 'shows', drawing: '', path: '', updatedAt: new Date() });
    await expect(resolvers.Query.mapPreview({}, { map: SiteMap.Shows })).resolves.toBeNull();
  });

  it.each([
    [SiteMap.Shows, 'shows'],
    [SiteMap.Places, 'places/all'],
    [SiteMap.PlacesEats, 'places/eats'],
    [SiteMap.PlacesDrinks, 'places/drinks'],
  ])('reads %s from MapPreview row %s', async (map, id) => {
    const preview = { id, drawing: 'abc', path: `maps/${id}/abc`, updatedAt: new Date() };
    find.mockResolvedValue(preview);

    await expect(resolvers.Query.mapPreview({}, { map })).resolves.toBe(preview);
    expect(find).toHaveBeenCalledExactlyOnceWith(mapPreviews, id);
  });
});
