import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  areasOf,
  mapDrawing,
  mapPreviewFolder,
  placesMapSnapshot,
  pointOf,
  showsMapSnapshot,
  viewOf,
} from './areas.ts';

const venue = (name: string, city: string | null, at: [number, number] | null, shows = 1) => ({
  name,
  city,
  coordinates: at && { latitude: at[0], longitude: at[1] },
  shows: Array.from({ length: shows }, () => name),
});

const garden = venue('Madison Square Garden', 'New York', [40.7506, -73.9935], 9);
const barclays = venue('Barclays Center', 'Brooklyn', [40.6827, -73.9753], 30);
const beacon = venue('Beacon Theatre', 'New York', [40.7805, -73.981], 14);
const capitol = venue('The Capitol Theatre', 'Port Chester', [41.0015, -73.6654], 20);
const bowl = venue('Westville Music Bowl', 'New Haven', [41.3112, -72.9582]);
const sphere = venue('Sphere', 'Las Vegas', [36.1211, -115.162], 21);

describe('areasOf', () => {
  it('puts venues near each other in one area, from the most shows to the fewest', () => {
    const areas = areasOf([garden, sphere, barclays, beacon]);
    assert.deepEqual(
      areas.map(({ name, shows }) => [name, shows]),
      [
        // Two of its venues are in New York, and one in Brooklyn has more shows than both
        ['New York', 53],
        ['Las Vegas', 21],
      ]
    );
    assert.deepEqual(
      areas[0].venues.map(({ name }) => name),
      ['Barclays Center', 'Beacon Theatre', 'Madison Square Garden']
    );
  });

  it('joins areas through a venue that is near both, whatever the order', () => {
    // New Haven is 110 km from New York, and Port Chester is between them
    assert.equal(areasOf([garden, bowl]).length, 2);
    for (const venues of [
      [garden, bowl, capitol],
      [capitol, bowl, garden],
    ]) {
      const [area, ...others] = areasOf(venues);
      assert.equal(area.shows, 30);
      assert.deepEqual(others, []);
    }
  });

  it('looks at where most of the shows are, and not at every venue', () => {
    // Port Chester has the venue with the most, and New York more between its three
    const [{ bounds }] = areasOf([garden, barclays, beacon, capitol, bowl]);
    assert.deepEqual(bounds, [-73.9935, 40.6827, -73.9753, 40.7805]);
  });

  it("keeps a venue that isn't on the map with its city's others", () => {
    const unplaced = venue('The Basement', 'Las Vegas', null);
    const [vegas, ...others] = areasOf([sphere, unplaced]);
    assert.equal(vegas.shows, 22);
    assert.deepEqual(vegas.bounds, [-115.162, 36.1211, -115.162, 36.1211]);
    assert.deepEqual(others, []);
  });

  it('has an area for a venue nothing is known of, which has no place on the map', () => {
    const [area] = areasOf([venue('Somewhere', null, null)]);
    assert.equal(area.name, 'Somewhere');
    assert.equal(area.bounds, undefined);
    assert.equal(areasOf([venue('Here', null, null), venue('There', null, null)]).length, 2);
    assert.deepEqual(areasOf([]), []);
  });
});

describe('showsMapSnapshot', () => {
  it('has the pins on the map, and opens at the first area that is on it', () => {
    const unplaced = venue('The Basement', 'Las Vegas', null);
    assert.deepEqual(showsMapSnapshot([unplaced, sphere, garden]), {
      bounds: [-115.162, 36.1211, -115.162, 36.1211],
      pins: [
        { name: 'Sphere', latitude: 36.1211, longitude: -115.162, shows: 21 },
        { name: 'Madison Square Garden', latitude: 40.7506, longitude: -73.9935, shows: 9 },
      ],
    });
    assert.equal(showsMapSnapshot([unplaced]), undefined);
  });

  it('ignores out-of-range coordinates and keeps polar bounds finite in viewOf', () => {
    assert.equal(pointOf({ coordinates: { latitude: 95, longitude: -74 } }), undefined);
    assert.equal(pointOf({ coordinates: { latitude: 40, longitude: 200 } }), undefined);
    assert.equal(pointOf({ coordinates: { latitude: Number.NaN, longitude: 0 } }), undefined);
    assert.deepEqual(pointOf({ coordinates: { latitude: 40.7, longitude: -74 } }), {
      latitude: 40.7,
      longitude: -74,
    });

    const polar = viewOf([-74, -90, -73, 90], 'desktop');
    assert.ok(Number.isFinite(polar.center[0]) && Number.isFinite(polar.center[1]));
    assert.ok(Number.isFinite(polar.zoom));
  });
});

describe('mapDrawing', () => {
  it('hashes a snapshot deterministically and changes when a pin or style changes', () => {
    const shows = showsMapSnapshot([sphere, garden])!;
    const places = placesMapSnapshot([sphere, garden])!;
    const another = showsMapSnapshot([sphere, garden, barclays])!;

    assert.equal(mapDrawing(shows), mapDrawing(showsMapSnapshot([sphere, garden])!));
    assert.notEqual(mapDrawing(shows), mapDrawing(places));
    assert.notEqual(mapDrawing(shows), mapDrawing(another));
    assert.equal(
      mapPreviewFolder('places/all', mapDrawing(places)),
      `maps/places/all/${mapDrawing(places)}`
    );
  });
});
