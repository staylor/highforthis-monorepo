// The map of the shows, with a stand-in for MapLibre. It runs in a browser (`pnpm test:browser`),
// verifying what this map has that a venue's doesn't: venue-map.test.browser.tsx has the rest.
import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import {
  pinLayers,
  SHOWS_MAP_FRAMES,
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
} from '@highforthis/shared/shows-map';

import {
  asked,
  callsTo,
  drawnMap,
  finish,
  library,
  mapWords,
  pointer,
  renderMap,
  renderReady,
  rested,
  until,
} from './map.fixtures.ts';
import { ShowsMap } from './shows-map.tsx';

const inEachFrame = <T,>(of: (frame: ShowsMapFrame) => T) =>
  Object.fromEntries(SHOWS_MAP_FRAMES.map((frame) => [frame, of(frame)])) as Record<
    ShowsMapFrame,
    T
  >;
/** A picture as GraphQL draws it: at twice its frame's size */
const picture = (theme: string) =>
  inEachFrame((frame) => {
    const { width, height } = showsMapFrames[frame];
    const size = `width="${width * 2}" height="${height * 2}"`;
    return (
      'data:image/svg+xml,' +
      encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${size} id="${theme}"/>`)
    );
  });
const preview = { light: picture('light'), dark: picture('dark') };

const words = {
  ...mapWords,
  map: 'Map of the shows',
  areas: 'Areas',
  failed: "The map couldn't load.",
};
const viewsOf = (longitude: number, latitude: number) =>
  inEachFrame((frame): MapView => ({
    center: [longitude, latitude],
    zoom: 9 + SHOWS_MAP_FRAMES.indexOf(frame) / 2,
  }));
const newYork = viewsOf(-73.95, 40.7);
const vegas = viewsOf(-115.15, 36.15);
/** The frame at the width of the page the tests are in */
const frame = SHOWS_MAP_FRAMES.find((name) => matchMedia(showsMapFrames[name].media).matches)!;

const map = (label = words.map) => (
  <ShowsMap
    library={library}
    preview={preview}
    venues={[
      {
        id: 'sphere',
        name: 'Sphere',
        href: '/venue/sphere',
        place: 'Las Vegas, NV',
        latitude: 36.12,
        longitude: -115.16,
        shows: [{ date: '04/08', name: '<b>Wilco</b>', href: '/shows/s1' }],
      },
    ]}
    areas={[
      { label: 'New York (2)', views: newYork },
      { label: 'Las Vegas (1)', views: vegas },
    ]}
    words={{ ...words, map: label }}
  />
);

type View = ReturnType<typeof renderMap>;
const button = (view: View, index: number) => view.$$('button')[index] as HTMLButtonElement;
const sources = (view: View) =>
  Array.from(view.$$('source'), (source) => [
    source.getAttribute('media'),
    source.getAttribute('srcset'),
  ]);
const eachFrames = (pictures: Record<ShowsMapFrame, string>) =>
  SHOWS_MAP_FRAMES.map((name) => [showsMapFrames[name].media, `${pictures[name]} 2x`]);

const pin = (properties: object) => ({
  features: [{ geometry: { type: 'Point', coordinates: [-115.16, 36.12] }, properties }],
});

describe('ShowsMap', () => {
  it('shows the preview until interacted with, then upgrades to MapLibre', async (t) => {
    const view = renderMap(t, map());
    assert.equal(asked(view), false);
    assert.equal(view.$('img')?.getAttribute('src'), preview.light.desktop);
    assert.deepEqual(sources(view), eachFrames(preview.light));
    assert.equal(view.$('img')?.getAttribute('alt'), words.map);
    assert.ok(view.$('a[href="https://www.openstreetmap.org/copyright"]'));
    assert.equal(view.$('a[href="https://openmaptiles.org/"]')?.textContent, words.openMapTiles);

    // Toggling dark mode swaps the preview of every frame
    document.documentElement.classList.add('dark');
    await until(() => view.$('img')?.getAttribute('src') === preview.dark.desktop);
    assert.deepEqual(sources(view), eachFrames(preview.dark));
    document.documentElement.classList.remove('dark');
    await until(() => view.$('img')?.getAttribute('src') === preview.light.desktop);

    // A pointer resting on the map upgrades it, keeping the preview until load
    await pointer(view, 'pointermove');
    await rested();
    assert.equal(asked(view), true);
    const drawn = await drawnMap();
    assert.ok(view.$('img'));
    // It's where the preview was drawn from, with the same pins on it, and takes its place once it's
    // still: until then its words fade in
    assert.deepEqual(drawn.options.center, newYork[frame].center);
    assert.equal(drawn.options.zoom, newYork[frame].zoom);
    assert.match(drawn.options.style, /\/positron$/);
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('load');
    });
    assert.deepEqual(
      callsTo(drawn, 'addLayer').map(([, layer]) => layer),
      pinLayers('venues', false)
    );
    assert.ok(view.$('img'));
    await view.act(() => drawn.fire('idle'));
    assert.equal(view.$('img'), null);
    await view.act(() => button(view, 1).click());
    assert.deepEqual(callsTo(drawn, 'flyTo')[0][1], vegas[frame]);
  });

  it("opens MapLibre where each frame's picture was drawn from", async (t) => {
    for (const name of SHOWS_MAP_FRAMES) {
      t.mock.method(window, 'matchMedia', (query: string) => ({
        matches: query === showsMapFrames[name].media,
      }));
      const { drawn } = await renderReady(t, map());
      assert.deepEqual(drawn.options.center, newYork[name].center);
      assert.equal(drawn.options.zoom, newYork[name].zoom);
    }
  });

  it('opens MapLibre directly at an area when its button is clicked on the preview', async (t) => {
    const view = renderMap(t, map());
    await view.act(() => button(view, 1).click());
    assert.equal(asked(view), true);
    const drawn = await drawnMap();
    assert.deepEqual(drawn.options.center, vegas[frame].center);
    await finish(view, drawn);
    assert.equal(view.$('img'), null);
    await view.act(() => button(view, 0).click());
    assert.deepEqual(callsTo(drawn, 'flyTo')[0][1], newYork[frame]);
  });

  it('honors an area picked after the style arrives without recentering on a theme change', async (t) => {
    const view = renderMap(t, map());
    await pointer(view, 'pointermove');
    const drawn = await drawnMap();
    await view.act(() => drawn.fire('style.load'));
    await view.act(() => button(view, 1).click());
    await view.act(() => drawn.fire('idle'));
    assert.deepEqual(
      callsTo(drawn, 'jumpTo').map((call) => call[1]),
      [vegas[frame]]
    );
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    await view.act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'addSource').length, 2);
    assert.equal(callsTo(drawn, 'jumpTo').length, 1);
    assert.equal(callsTo(drawn, 'flyTo').length, 0);
  });

  it("opens a venue's card from its pin, with links to it and its shows", async (t) => {
    const { drawn } = await renderReady(t, map());
    const [[, , source]] = callsTo(drawn, 'addSource');
    assert.deepEqual(source.data.features[0].properties, {
      id: 'sphere',
      revision: 0,
      name: 'Sphere',
      shows: 1,
    });
    drawn.fire('click', { features: source.data.features });
    await until(() => callsTo(drawn, 'card').length === 1);
    const card: HTMLElement = callsTo(drawn, 'card')[0][1];
    // A name is words, whatever is in it
    assert.equal(card.textContent, 'SphereLas Vegas, NV04/08<b>Wilco</b>');
    assert.deepEqual(
      Array.from(card.querySelectorAll('a'), (link) => link.getAttribute('href')),
      ['/venue/sphere', '/shows/s1']
    );
  });

  it('closes the card with Escape, and puts the keyboard back on the map', async (t) => {
    const { drawn } = await renderReady(t, map());
    drawn.fire('click', pin({ id: 'sphere' }));
    await until(() => callsTo(drawn, 'card').length === 1);
    const card: HTMLElement = callsTo(drawn, 'card')[0][1];
    const press = (key: string) =>
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    card.querySelector('a')?.focus();
    press('a');
    assert.equal(card.isConnected, true);
    press('Escape');
    assert.equal(card.isConnected, false);
    assert.equal(document.activeElement?.tagName, 'CANVAS');
  });

  it('goes nearer to take apart the venues in one pin', async (t) => {
    const { drawn } = await renderReady(t, map());
    drawn.fire('click', pin({ cluster: true, cluster_id: 1, revision: 0 }));
    await until(() => callsTo(drawn, 'easeTo').length === 1);
    assert.deepEqual(callsTo(drawn, 'easeTo')[0][1], { center: [-115.16, 36.12], zoom: 11.5 });
    assert.equal(callsTo(drawn, 'card').length, 0);
  });

  it('draws another map when the language changes, and takes the first away', async (t) => {
    const { drawn, root, act } = await renderReady(t, map());
    await act(() => root.render(map('Mapa de los conciertos')));
    await until(() => window.fakeMaps.length === 2);
    assert.equal(drawn.removed, true);
    assert.equal(window.fakeMaps[1].options.locale['Map.Title'], 'Mapa de los conciertos');
  });

  it('is drawn by MapLibre when its preview is missing, and says so when that fails too', async (t) => {
    t.mock.method(console, 'error', () => {});
    // A missing preview still gives MapLibre a chance to show the map.
    const unavailable = renderMap(t, map());
    await unavailable.act(() => unavailable.$('img')?.dispatchEvent(new Event('error')));
    const drawn = await drawnMap();
    assert.equal(unavailable.$('[role="status"]'), null);
    await unavailable.act(() => drawn.fire('error', { error: new Error('No style') }));
    assert.equal(unavailable.$('[role="status"]')?.textContent, words.failed);
    assert.equal(unavailable.$$('button').length, 0);
  });

  const placesMap = (names: string[], pictures?: typeof preview) => (
    <ShowsMap
      library={library}
      preview={pictures}
      plain
      venues={names.map((name, index) => ({
        id: name.toLowerCase(),
        name,
        place: 'Bar',
        latitude: 40.7,
        longitude: -73.9 - index,
      }))}
      areas={[{ label: 'New York', views: names.length > 1 ? newYork : vegas }]}
      words={{ ...words, map: 'Map of the places' }}
    />
  );

  it("draws the places at once when there's no picture of them", async (t) => {
    const view = renderMap(t, placesMap(['Tavern']));
    const drawn = await drawnMap();
    assert.equal(view.$('img'), null);
    await finish(view, drawn);
    assert.equal(asked(view), false);
    assert.deepEqual(
      callsTo(drawn, 'addLayer').map(([, layer]) => layer),
      pinLayers('venues', false, true)
    );
    const [[, , source]] = callsTo(drawn, 'addSource');
    assert.equal(source.data.features[0].properties.shows, 1);
    drawn.fire('click', { features: source.data.features });
    await until(() => callsTo(drawn, 'card').length === 1);
    assert.equal(callsTo(drawn, 'card')[0][1].textContent, 'TavernBar');
  });

  it("has all there is to say about a place on its card, whose name isn't a link", async (t) => {
    const view = renderMap(
      t,
      <ShowsMap
        library={library}
        plain
        descriptionLang="en"
        venues={[
          {
            id: 'tavern',
            name: 'Tavern',
            emoji: '🍸',
            place: 'Bar · Red Hook',
            latitude: 40.7,
            longitude: -73.9,
            about: {
              description: 'Cash only.\n<b>No</b> phones.',
              address: {
                text: '253 Conover St\nBrooklyn, NY 11231',
                href: 'https://maps.example/',
              },
              website: 'https://tavern.example/',
            },
          },
        ]}
        areas={[{ label: 'New York', views: newYork }]}
        words={{ ...words, openInMaps: 'Abrir en Mapas', website: 'Sitio web' }}
      />
    );
    const drawn = await drawnMap();
    await finish(view, drawn);
    drawn.fire('click', pin({ id: 'tavern' }));
    await until(() => callsTo(drawn, 'card').length === 1);
    const card: HTMLElement = callsTo(drawn, 'card')[0][1];
    assert.deepEqual(
      Array.from(card.querySelectorAll('p'), (line) => [line.textContent, line.lang]),
      [
        ['🍸 Tavern', ''],
        ['Bar · Red Hook', ''],
        ['Cash only.\n<b>No</b> phones.', 'en'],
        ['253 Conover St\nBrooklyn, NY 11231', ''],
        ['Sitio web →', ''],
      ]
    );
    assert.deepEqual(
      Array.from(card.querySelectorAll('a'), (link) => [
        link.getAttribute('href'),
        link.target,
        link.title,
        link.getAttribute('aria-label'),
      ]),
      [
        ['https://maps.example/', '_blank', 'Abrir en Mapas', null],
        ['https://tavern.example/', '_blank', '', 'Sitio web: Tavern'],
      ]
    );
  });

  it("says so when a map without a picture can't be drawn", async (t) => {
    t.mock.method(console, 'error', () => {});
    const view = renderMap(t, placesMap(['Tavern']));
    const drawn = await drawnMap();
    await view.act(() => drawn.fire('error', { error: new Error('No style') }));
    assert.equal(view.$('[role="status"]')?.textContent, words.failed);
  });

  it('tries a failed map again on the next filter, even if it leaves the same pins', async (t) => {
    t.mock.method(console, 'error', () => {});
    const view = renderMap(t, placesMap(['Tavern', 'Diner']));
    const drawn = await drawnMap();
    await view.act(() => drawn.fire('error', { error: new Error('No style') }));

    await view.act(() => view.root.render(placesMap(['Diner'])));
    await until(() => window.fakeMaps.length === 2);
    const next = window.fakeMaps[1];
    assert.deepEqual(next.options.center, vegas[frame].center);
    await view.act(() => next.fire('error', { error: new Error('No style') }));
    assert.equal(view.$('[role="status"]')?.textContent, words.failed);

    await view.act(() => view.root.render(placesMap(['Diner'])));
    await until(() => window.fakeMaps.length === 3);
    await finish(view, window.fakeMaps[2]);
    assert.equal(view.$('[role="status"]'), null);
    assert.equal(asked(view), false);
  });

  it('ignores removed pins while MapLibre still shows the previous filter', async (t) => {
    const view = await renderReady(t, placesMap(['Tavern', 'Diner', 'Cafe'], preview));
    const { drawn } = view;
    const [[, , source]] = callsTo(drawn, 'addSource');
    const [tavern, diner, cafe] = source.data.features;
    await view.act(() => view.root.render(placesMap(['Diner'])));
    await until(() => callsTo(drawn, 'setData').length === 1);

    // One old position has been taken by the diner, the other no longer exists.
    drawn.fire('click', { features: [tavern] });
    drawn.fire('click', { features: [cafe] });
    assert.equal(callsTo(drawn, 'card').length, 0);
    assert.equal(callsTo(drawn, 'easeTo').length, 0);

    drawn.fire('click', { features: [diner] });
    await until(() => callsTo(drawn, 'card').length === 1);
    const card: HTMLElement = callsTo(drawn, 'card')[0][1];
    assert.equal(card.textContent, 'DinerBar');
  });

  it('only zooms into clusters made from the current filter', async (t) => {
    const view = await renderReady(t, placesMap(['Tavern', 'Diner', 'Cafe'], preview));
    const { drawn } = view;
    const [[, , source]] = callsTo(drawn, 'addSource');
    const cluster = (revision: number) => pin({ cluster: true, cluster_id: 1, revision });
    await view.act(() => view.root.render(placesMap(['Tavern', 'Diner'])));
    await until(() => callsTo(drawn, 'setData').length === 1);
    const [[, data]] = callsTo(drawn, 'setData');
    await view.act(() => drawn.fire('click', cluster(source.data.features[0].properties.revision)));
    assert.equal(callsTo(drawn, 'easeTo').length, 0);
    await view.act(() => drawn.fire('click', cluster(data.features[0].properties.revision)));
    assert.equal(callsTo(drawn, 'easeTo').length, 1);
  });

  it('keeps the map when a filter changes its places, and goes to those left', async (t) => {
    const view = await renderReady(t, placesMap(['Tavern', 'Diner'], preview));
    const { drawn } = view;
    drawn.fire('click', pin({ id: 'tavern' }));
    await until(() => callsTo(drawn, 'card').length === 1);
    const card: HTMLElement = callsTo(drawn, 'card')[0][1];
    await view.act(() => view.root.render(placesMap(['Diner'])));
    await until(() => callsTo(drawn, 'setData').length === 1);
    const [[, data]] = callsTo(drawn, 'setData');
    assert.deepEqual(
      data.features.map((feature: any) => feature.properties.name),
      ['Diner']
    );
    assert.equal(card.isConnected, false);
    assert.deepEqual(callsTo(drawn, 'flyTo')[0][1], vegas[frame]);
    assert.equal(window.fakeMaps.length, 1);
    assert.equal(drawn.removed, false);
  });

  it('draws the map when a filter leaves places there is no picture of', async (t) => {
    const view = renderMap(t, placesMap(['Tavern', 'Diner'], preview));
    assert.ok(view.$('img'));
    await view.act(() => view.root.render(placesMap(['Diner'])));
    const drawn = await drawnMap();
    assert.deepEqual(drawn.options.center, vegas[frame].center);
  });

  it('draws the map when a filter drops the picture without changing the pins', async (t) => {
    const view = renderMap(t, placesMap(['Tavern'], preview));
    assert.ok(view.$('img'));
    await view.act(() => view.root.render(placesMap(['Tavern'])));
    const drawn = await drawnMap();
    assert.equal(view.$('img'), null);
    assert.deepEqual(drawn.options.center, vegas[frame].center);
  });
});
