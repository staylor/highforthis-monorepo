import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { venueMapRenderer } from './venue-map.ts';

const backgroundStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f5f5f5' } }],
};

describe('venueMapRenderer', () => {
  it('shares a style between the venues of a batch', async (t) => {
    const fetched = t.mock.method(globalThis, 'fetch', async () => Response.json(backgroundStyle));
    const draw = venueMapRenderer();
    const first = await draw(40.72, -73.99, 'light');
    assert.equal(new TextDecoder().decode(first.subarray(0, 4)), 'RIFF');
    await draw(40.73, -73.98, 'light');
    assert.equal(fetched.mock.callCount(), 1);
  });

  it("starts over after a failed draw, as the tiles' address changes", async (t) => {
    let styleFetches = 0;
    t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://tiles.openfreemap.org/styles/')) {
        styleFetches++;
        if (styleFetches === 1) {
          return Response.json({
            version: 8,
            sources: {
              openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
            },
            layers: [
              {
                id: 'roads',
                type: 'line',
                source: 'openmaptiles',
                'source-layer': 'transportation',
              },
            ],
          });
        }
        return Response.json(backgroundStyle);
      }
      if (url === 'https://tiles.openfreemap.org/planet') {
        return Response.json({
          tiles: ['https://tiles.openfreemap.org/planet/pruned/{z}/{x}/{y}.pbf'],
          minzoom: 0,
          maxzoom: 14,
        });
      }
      // Tile server failure causes strict renderSVG to reject
      return new Response('Service Unavailable', { status: 503 });
    });

    const draw = venueMapRenderer();
    await assert.rejects(draw(40.72, -73.99, 'light'));
    assert.equal(styleFetches, 1);

    // The failed renderer was evicted, so the next draw re-fetches the style and succeeds
    const recovered = await draw(40.72, -73.99, 'light');
    assert.equal(styleFetches, 2);
    assert.equal(new TextDecoder().decode(recovered.subarray(8, 12)), 'WEBP');
  });
});
