import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SVGMapRenderer } from '@versatiles/svg-renderer';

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

  it('keeps a replacement renderer when another draw on the old one fails late', async (t) => {
    const fetched = t.mock.method(globalThis, 'fetch', async () => Response.json(backgroundStyle));
    const late = Promise.withResolvers<string>();
    let calls = 0;
    t.mock.method(SVGMapRenderer.prototype, 'renderSVG', async () => {
      if (++calls === 1) return late.promise;
      if (calls === 2) throw new Error('No tile');
      return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"></svg>';
    });

    const draw = venueMapRenderer();
    const pending = draw(40.72, -73.99, 'light');
    await assert.rejects(draw(40.73, -73.98, 'light'), /No tile/);
    await draw(40.74, -73.97, 'light');
    late.reject(new Error('Timeout'));
    await assert.rejects(pending, /Timeout/);
    await draw(40.75, -73.96, 'light');
    assert.equal(fetched.mock.callCount(), 2);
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
