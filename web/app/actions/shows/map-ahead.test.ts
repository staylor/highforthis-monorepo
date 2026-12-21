import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import { keptShowsMap, showsMapPreviewUrls } from '#/actions/shows-map.ts';
import type { GraphQLClient } from '#/lib/graphql.ts';
import { logger } from '#/lib/logger.ts';
import { SHOWS_MAP_FRAMES } from '#/ui/public/shows-map-pins.ts';

import { drawShowsMapAhead, keepShowsMapDrawn } from './map-ahead.ts';

const themes = ['light', 'dark'] as const;

/** A venue in New York with this many shows coming up, as GraphQL has them */
const showsAt = (name: string, count: number, latitude: number) =>
  Array.from({ length: count }, (_, index) => ({
    node: {
      id: `${name}-${index}`,
      artists: [],
      schedule: { localDate: `2030-06-${10 + index}` },
      venue: {
        id: name,
        name,
        slug: name,
        city: 'New York',
        state: 'NY',
        coordinates: { latitude, longitude: -73.99 },
      },
    },
  }));

/** Stands in for GraphQL, which has whatever `edges` answers coming up */
function stubShows(edges: () => unknown[]) {
  let lookups = 0;
  const query = async () => {
    lookups++;
    return { shows: { edges: edges(), pageInfo: { hasNextPage: false } } };
  };
  return {
    gql: { query, mutate: query } as unknown as GraphQLClient,
    get lookups() {
      return lookups;
    },
  };
}

/** Stands in for the map's site, with an empty map, and records the theme of each one drawn */
function stubMap(t: TestContext, fails: (theme: string) => boolean = () => false) {
  const drawn: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (!url.startsWith('https://tiles.openfreemap.org/styles/')) {
      return new Response(new Uint8Array());
    }
    const theme = url.endsWith('/dark') ? 'dark' : 'light';
    drawn.push(theme);
    if (fails(theme)) return new Response('', { status: 500 });
    return Response.json({
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {},
      layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eee' } }],
    });
  });
  return drawn;
}

/** Which of a venue's previews are drawn, by the URLs its page has for them */
async function ready(name: string, shows: number, latitude: number) {
  const pins = [{ name, shows, latitude, longitude: -73.99 }];
  const urls = showsMapPreviewUrls([-73.99, latitude, -73.99, latitude], pins);
  const kept: string[] = [];
  for (const frame of SHOWS_MAP_FRAMES) {
    for (const theme of themes) {
      const { searchParams } = new URL(urls[theme][frame], 'http://localhost');
      const { preview } = keptShowsMap(frame, theme, searchParams);
      if (preview && (await preview).length > 0) kept.push(`${frame} ${theme}`);
    }
  }
  return kept;
}

const all = SHOWS_MAP_FRAMES.flatMap((frame) => themes.map((theme) => `${frame} ${theme}`));

describe('drawShowsMapAhead', () => {
  it('draws every preview the page has, and again only when the shows have changed', async (t) => {
    const drawn = stubMap(t);
    let shows = 2;
    const { gql } = stubShows(() => showsAt('Mercury Lounge', shows, 40.7222));
    assert.deepEqual(await ready('Mercury Lounge', 2, 40.7222), []);

    await drawShowsMapAhead(gql);
    assert.deepEqual(await ready('Mercury Lounge', 2, 40.7222), all);
    assert.equal(drawn.length, all.length);

    await drawShowsMapAhead(gql);
    assert.equal(drawn.length, all.length);

    // The day of one is over
    shows = 1;
    await drawShowsMapAhead(gql);
    assert.deepEqual(await ready('Mercury Lounge', 1, 40.7222), all);
    assert.equal(drawn.length, all.length * 2);
  });

  it("draws the others when one can't be, and only that one the next time", async (t) => {
    let down = true;
    const drawn = stubMap(t, (theme) => down && theme === 'dark');
    const { gql } = stubShows(() => showsAt('Kings Theatre', 3, 40.6461));

    await assert.rejects(drawShowsMapAhead(gql), /4 of the shows map's previews failed/);
    assert.deepEqual(
      await ready('Kings Theatre', 3, 40.6461),
      all.filter((name) => name.endsWith('light'))
    );

    down = false;
    drawn.length = 0;
    await drawShowsMapAhead(gql);
    assert.deepEqual(drawn, ['dark', 'dark', 'dark', 'dark']);
    assert.deepEqual(await ready('Kings Theatre', 3, 40.6461), all);
  });

  it('has nothing to draw without a venue on the map', async (t) => {
    const drawn = stubMap(t);
    await drawShowsMapAhead(stubShows(() => []).gql);
    assert.deepEqual(drawn, []);
  });
});

describe('keepShowsMapDrawn', () => {
  it('looks at the shows now and every five minutes, also after it fails', async (t) => {
    const timers = t.useFakeTimers();
    const warnings = t.mock.method(logger, 'warn', () => {});
    let down = false;
    const shows = stubShows(() => {
      if (down) throw new Error('GraphQL is down');
      return [];
    });
    await keepShowsMapDrawn(shows.gql);
    assert.equal(shows.lookups, 1);

    const minutes = async (count: number) => {
      timers.advance(count * 60_000);
      // What the timer started finishes, and sets the next one
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    await minutes(4);
    assert.equal(shows.lookups, 1);
    down = true;
    await minutes(1);
    assert.equal(shows.lookups, 2);
    assert.equal(warnings.mock.calls.length, 1);
    down = false;
    await minutes(5);
    assert.equal(shows.lookups, 3);
    assert.equal(warnings.mock.calls.length, 1);
  });
});
