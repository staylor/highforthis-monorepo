import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { fitShowsMapView, showsMapRenderer } from './shows-map.ts';

const backgroundStyle = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f5f5f5' } }],
};

describe('showsMapRenderer', () => {
  it('computes centered Web Mercator views capped at zoom 13', () => {
    const single = fitShowsMapView([-73.99, 40.72, -73.99, 40.72], 420, 520);
    assert.equal(single.lon, -73.99);
    assert.ok(Math.abs(single.lat - 40.72) < 1e-6);
    assert.equal(single.zoom, 13);

    const metro = fitShowsMapView([-74.1, 40.6, -73.8, 40.9], 960, 540);
    assert.ok(metro.zoom >= 9 && metro.zoom < 13, `unexpected zoom ${metro.zoom}`);
  });

  it('renders a WebP shows map preview with clustered venue pins and reuses the renderer', async (t) => {
    let styleFetches = 0;
    t.mock.method(globalThis, 'fetch', async () => {
      styleFetches++;
      return Response.json(backgroundStyle);
    });

    const draw = showsMapRenderer({ maxAgeMs: 10_000, idleMs: 30 });
    const webp = await draw({
      bounds: [-74.02, 40.68, -73.94, 40.76],
      pins: [
        { latitude: 40.72, longitude: -73.99, shows: 3, name: 'Bowery Ballroom' },
        { latitude: 40.7205, longitude: -73.9895, shows: 2, name: 'Mercury Lounge' },
        { latitude: 40.715, longitude: -73.966, shows: 1, name: '285 Kent' },
      ],
      theme: 'light',
      size: 'mobile',
    });

    assert.equal(new TextDecoder().decode(webp.subarray(0, 4)), 'RIFF');
    assert.equal(new TextDecoder().decode(webp.subarray(8, 12)), 'WEBP');
    assert.equal(styleFetches, 1);

    await draw({
      bounds: [-74.02, 40.68, -73.94, 40.76],
      pins: [{ latitude: 40.72, longitude: -73.99, shows: 1, name: 'Bowery Ballroom' }],
      theme: 'light',
      size: 'desktop',
    });
    assert.equal(styleFetches, 1);
  });
});
