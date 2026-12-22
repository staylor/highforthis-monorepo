import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { renderShowsMapImage } from './shows-map.ts';
import { renderVenueMapImage } from './venue-map.ts';

describe('map preview caches', () => {
  const maps = {
    venue: (latitude: number) => renderVenueMapImage(latitude, -74, 'light'),
    shows: (latitude: number) =>
      renderShowsMapImage({ bounds: [-74, latitude, -74, latitude], pins: [] }, 'light', 'phone'),
  };

  for (const [name, draw] of Object.entries(maps)) {
    it(`keeps a replacement ${name} preview when the evicted draw fails`, async (t) => {
      const first = Promise.withResolvers<Response>();
      const rest = Promise.withResolvers<Response>();
      let calls = 0;
      t.mock.method(globalThis, 'fetch', () => (++calls === 1 ? first : rest).promise);

      const original = draw(0);
      // Fill even the larger cache before the first draw finishes.
      const others = Array.from({ length: 50 }, (_, index) => draw(index + 1));
      const retry = draw(0);
      assert.notEqual(retry, original);

      first.resolve(new Response(null, { status: 503 }));
      await assert.rejects(original, /503/);
      const joined = draw(0);
      rest.resolve(new Response(null, { status: 503 }));
      await Promise.allSettled([...others, retry, joined]);
      assert.equal(joined, retry);
    });
  }
});
