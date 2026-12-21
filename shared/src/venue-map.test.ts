import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { venueMapRenderer } from './venue-map.ts';

const backgroundStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f5f5f5' } }],
};

describe('venueMapRenderer', () => {
  it('reuses a renderer within maxAgeMs and refreshes after expiry or idleMs', async (t) => {
    let now = 1_000;
    let styleFetches = 0;
    t.mock.method(Date, 'now', () => now);
    t.mock.method(globalThis, 'fetch', async () => {
      styleFetches++;
      return Response.json(backgroundStyle);
    });

    const draw = venueMapRenderer({ maxAgeMs: 10_000, idleMs: 30 });
    const first = await draw(40.72, -73.99, 'light');
    assert.equal(new TextDecoder().decode(first.subarray(0, 4)), 'RIFF');
    assert.equal(styleFetches, 1);

    // Within maxAgeMs and before idleMs fires, the cached renderer is reused
    await draw(40.73, -73.98, 'light');
    assert.equal(styleFetches, 1);

    // Once maxAgeMs passes, the next draw re-fetches style and TileJSON
    now += 10_000;
    await draw(40.74, -73.97, 'light');
    assert.equal(styleFetches, 2);

    // After idleMs without an active draw, cached renderers are released
    await new Promise((resolve) => setTimeout(resolve, 60));
    await draw(40.75, -73.96, 'light');
    assert.equal(styleFetches, 3);
  });

  it('drops a renderer after a failed draw so stale TileJSON snapshots recover', async (t) => {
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
