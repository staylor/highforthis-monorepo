import assert from 'node:assert/strict';
import { describe, it, type TestContext } from 'node:test';

import type { SVGMapRendererOptions } from '@versatiles/svg-renderer';
import sharp from 'sharp';

import { viewOf } from './areas.ts';
import { clustersAt, drawShowsMap } from './shows-map-drawing.ts';
import { pinLayers, SHOWS_MAP_FRAMES, showsMapFrames, type ShowsMapPin } from './shows-map.ts';

type Style = SVGMapRendererOptions['style'];

const bowery = { name: 'Bowery Ballroom', latitude: 40.7204, longitude: -73.9934, shows: 3 };
const mercury = { name: 'Mercury Lounge', latitude: 40.7222, longitude: -73.9867, shows: 2 };
const kings = { name: 'Kings Theatre', latitude: 40.6461, longitude: -73.9574, shows: 4 };
const metLife = { name: 'MetLife Stadium', latitude: 40.8135, longitude: -74.0745, shows: 8 };
const bounds = [-74.0745, 40.6461, -73.9574, 40.8135] as const;

/** Where a place is in a frame that's looking from `view`, in pixels from its middle */
function placeIn(view: ReturnType<typeof viewOf>, { longitude, latitude }: ShowsMapPin) {
  const world = 512 * 2 ** view.zoom;
  const y = (degrees: number) =>
    Math.log(Math.tan(Math.PI / 4 + (degrees * Math.PI) / 360)) / (2 * Math.PI);
  return {
    x: ((longitude - view.center[0]) / 360) * world,
    y: (y(view.center[1]) - y(latitude)) * world,
  };
}

/** The radius `circle-radius` has for a pin with this many shows */
const radiusOf = (shows: number) => 13 + (15 * (Math.sqrt(shows) - 1)) / 9;

/** A map with nothing on it but the pins, whose letters are all blank */
function stubMap(t: TestContext, glyphs = () => new Response(new Uint8Array())) {
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) =>
    String(input).startsWith('https://tiles.openfreemap.org/styles/')
      ? Response.json({
          version: 8,
          glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
          sources: {},
          layers: [
            { id: 'background', type: 'background', paint: { 'background-color': '#f5f5f5' } },
          ],
        })
      : glyphs()
  );
}

describe('viewOf', () => {
  it('has every pin in every frame, with room around it, at the narrowest the page makes it', () => {
    for (const name of SHOWS_MAP_FRAMES) {
      const { narrowest, height } = showsMapFrames[name];
      const view = viewOf(bounds, name);
      for (const pin of [kings, metLife]) {
        const { x, y } = placeIn(view, pin);
        // Half of a name of 7 ems, and its halo
        assert.ok(Math.abs(x) <= narrowest / 2 - 43.5, `${pin.name} is ${x} across in ${name}`);
        assert.ok(y >= 39 - height / 2, `${pin.name} is ${y} down in ${name}`);
        // Its name goes under it, and the map's credits under that
        assert.ok(y <= height / 2 - 71, `${pin.name} is ${y} down in ${name}`);
      }
    }
  });

  it("doesn't go nearer to a single venue than the streets around it", () => {
    const { longitude, latitude } = bowery;
    const view = viewOf([longitude, latitude, longitude, latitude], 'phone');
    assert.equal(view.zoom, 13);
    const { x, y } = placeIn(view, bowery);
    assert.equal(x, 0);
    assert.ok(Math.abs(y) < 20, `It's ${y} down`);
  });
});

describe('clustersAt', () => {
  const shows = (zoom: number) =>
    clustersAt([bowery, mercury, kings], zoom)
      .map(({ properties }) => [properties?.shows, properties?.name])
      .sort();

  it('makes one pin of venues that are on top of each other, with all their shows', () => {
    assert.deepEqual(shows(10.4), [
      [4, 'Kings Theatre'],
      [5, undefined],
    ]);
  });

  it('takes them apart nearer to, at the zoom MapLibre does', () => {
    assert.equal(shows(11.9).length, 2);
    assert.equal(shows(12).length, 3);
    assert.deepEqual(shows(14), [
      [2, 'Mercury Lounge'],
      [3, 'Bowery Ballroom'],
      [4, 'Kings Theatre'],
    ]);
  });
});

describe('pinLayers', () => {
  it('gives the numbers their place first, then the names, and neither what is under a pin', () => {
    const layers = pinLayers('venues', false);
    // A map places its words from the last layer to the first
    assert.deepEqual(
      layers.map(({ id }) => id),
      ['venue-pins', 'venue-room', 'venue-names', 'venue-counts']
    );
    const layouts = new Map(layers.map(({ id, layout }) => [id, JSON.stringify(layout)]));
    assert.doesNotMatch(layouts.get('venue-names')!, /overlap|ignore-placement/);
    for (const id of ['venue-room', 'venue-counts']) {
      assert.doesNotMatch(layouts.get(id)!, /ignore-placement/);
    }
  });
});

describe('pinLayers for the places', () => {
  it('numbers only a pin that is several places', () => {
    const counts = pinLayers('venues', false, true).find(({ id }) => id === 'venue-counts');
    assert.deepEqual(counts && 'filter' in counts && counts.filter, ['has', 'point_count']);
  });
});

describe('drawShowsMap', () => {
  it("draws the pins at twice the frame's size, each where it is and as big as MapLibre has it", async (t) => {
    stubMap(t);
    for (const name of SHOWS_MAP_FRAMES) {
      const frame = showsMapFrames[name];
      const view = viewOf(bounds, name);
      const avif = await drawShowsMap([kings, metLife], view, name, 'light');
      const { data, info } = await sharp(avif)
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height], [frame.width * 2, frame.height * 2]);

      const isPink = (x: number, y: number) => {
        const [red, green] = data.subarray((y * info.width + x) * 3);
        return red > 150 && green < 60;
      };
      for (const pin of [kings, metLife]) {
        const { x, y } = placeIn(view, pin);
        const row = Math.round(info.height / 2 + y * 2);
        const middle = Math.round(info.width / 2 + x * 2);
        const radius = radiusOf(pin.shows) * 2;
        for (const [away, pink] of [
          [0, true],
          [radius - 3, true],
          [radius + 3, false],
        ] as const) {
          for (const side of [-1, 1]) {
            const column = Math.round(middle + away * side);
            assert.equal(isPink(column, row), pink, `${pin.name} at ${away * side} in ${name}`);
          }
        }
      }
    }
  });

  it('draws one pin for venues that are on top of each other', async (t) => {
    stubMap(t);
    const view = viewOf(bounds, 'desktop');
    const avif = await drawShowsMap([bowery, mercury], view, 'desktop', 'light');
    const data = await sharp(avif).removeAlpha().raw().toBuffer();
    let pink = 0;
    for (let at = 0; at < data.length; at += 3) {
      if (data[at] > 150 && data[at + 1] < 60) pink++;
    }
    const area = Math.PI * (radiusOf(bowery.shows + mercury.shows) * 2) ** 2;
    assert.ok(Math.abs(pink / area - 1) < 0.05, `${pink} pixels of a pin of ${area}`);
  });

  it("draws see-through roads, without the words that aren't where MapLibre has them", async (t) => {
    const view = viewOf(bounds, 'small');
    const [longitude, latitude] = view.center;
    const road = [longitude - 1, longitude + 1].map((end) => [end, latitude]);
    const wordsAlong = (id: string): Style['layers'][number] => ({
      id,
      type: 'symbol',
      source: 'roads',
      layout: { 'symbol-placement': 'line', 'text-field': 'A', 'text-font': [id] },
    });
    stubMap(t);
    const stubbed = globalThis.fetch;
    const fonts = new Set<string>();
    t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
      const response = await stubbed(input);
      const [, font] = /\/fonts\/([^/]+)/.exec(String(input)) ?? [];
      if (font) {
        fonts.add(font);
        return response;
      }
      const style = (await response.json()) as Style;
      style.sources.roads = { type: 'geojson', data: { type: 'LineString', coordinates: road } };
      style.layers.push(
        {
          id: 'road',
          type: 'line',
          source: 'roads',
          paint: { 'line-color': '#00f', 'line-width': 20, 'line-opacity': 0.5 },
        },
        wordsAlong('road-shield'),
        wordsAlong('water-name')
      );
      return Response.json(style);
    });
    const avif = await drawShowsMap([kings, metLife], view, 'small', 'light');
    // The pins' own numbers and names
    assert.deepEqual([...fonts], ['Noto Sans Bold']);
    const { data, info } = await sharp(avif)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // The road is half blue and half the light grey under it, and 40 pixels across. An AVIF of a
    // lower quality is further from that on the whole, most of all beside the road's edges.
    const middle = (info.height / 2) * info.width + info.width / 2;
    const off: number[] = [];
    for (let row = -40; row < 40; row++) {
      const fromEdge = 20 - Math.abs(row + 0.5);
      if (Math.abs(fromEdge) < 2) continue;
      const color = fromEdge > 0 ? [122, 122, 250] : [245, 245, 245];
      for (let column = -60; column < 60; column++) {
        const pixel = (middle + row * info.width + column) * 3;
        off.push(...color.map((value, at) => Math.abs(value - data[pixel + at])));
      }
    }
    const average = off.reduce((sum, each) => sum + each, 0) / off.length;
    assert.ok(average < 0.7, `The road's colors are ${average} off`);
  });

  it('is in the dark for a reader who is', async (t) => {
    stubMap(t);
    const styles: string[] = [];
    const stubbed = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
      if (String(input).includes('/styles/')) styles.push(String(input));
      return stubbed(input);
    });
    await drawShowsMap([bowery], viewOf(bounds, 'small'), 'small', 'dark');
    assert.deepEqual(styles, ['https://tiles.openfreemap.org/styles/dark']);
  });

  // The server may have no fonts of its own, which leaves boxes for the letters of any words that
  // aren't drawn from the map's
  it("fails without the map's font, or its style", async (t) => {
    const draw = () => drawShowsMap([bowery], viewOf(bounds, 'small'), 'small', 'light');
    stubMap(t, () => new Response('', { status: 404 }));
    await assert.rejects(draw, /glyphs/);
    t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }));
    await assert.rejects(draw, /503/);
  });
});
