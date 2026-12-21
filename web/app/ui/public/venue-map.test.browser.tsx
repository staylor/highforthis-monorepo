// A venue's map, with a stand-in for MapLibre that notes what it's asked to do. It runs in a
// browser (`pnpm test:browser`), since the library and its styles load once the reader asks for it.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { VenueMap } from './venue-map.tsx';

interface FakeMap {
  options: {
    style: string;
    center: [number, number];
    zoom: number;
    locale: Record<string, string>;
  };
  calls: [name: string, ...args: any[]][];
  removed: boolean;
  fire(type: string, event?: object): void;
}

declare global {
  interface Window {
    fakeVenueMaps: FakeMap[];
  }
}

const fakeLibrary = `
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  export class Map {
    calls = []; handlers = {}; removed = false;
    touchZoomRotate = { disableRotation() {} };
    constructor(options) {
      this.options = options;
      options.container.append(canvas);
      window.fakeVenueMaps.push(this);
    }
    on(type, ...rest) { this.handlers[type] = rest.at(-1); }
    fire(type, event = {}) { this.handlers[type](event); }
    remove() { this.removed = true; canvas.remove(); }
    getCanvas() { return canvas; }
    addControl() {}
    addSource(...args) { this.calls.push(['addSource', ...args]); }
    addLayer(...args) { this.calls.push(['addLayer', ...args]); }
    setStyle(...args) { this.calls.push(['setStyle', ...args]); }
  }
  export class NavigationControl {}
`;
const script = URL.createObjectURL(new Blob([fakeLibrary], { type: 'text/javascript' }));
const stylesheet = 'data:text/css,';

const words = {
  map: 'Map of Bowery Ballroom',
  viewMap: 'View Map',
  loading: 'Loading…',
  failed: "The map couldn't load.",
  openInMaps: 'Open in Maps',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  credits: 'Map credits',
  scroll: 'Use Ctrl + scroll',
  scrollOnMac: 'Use ⌘ + scroll',
  twoFingers: 'Use two fingers',
};

const mapsUrl = 'https://maps.apple.com/?q=Bowery+Ballroom&ll=40.72%2C-73.99&z=18';

const venueMap = (
  props: { script?: string; label?: string; latitude?: number; longitude?: number } = {}
) => (
  <VenueMap
    library={{ script: props.script ?? script, stylesheet }}
    latitude={props.latitude ?? 40.72}
    longitude={props.longitude ?? -73.99}
    mapsUrl={mapsUrl}
    words={{ ...words, map: props.label ?? words.map }}
  />
);

async function until(done: () => unknown) {
  for (let tries = 0; !done(); tries++) {
    assert.ok(tries < 200, `Waited too long for ${done}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function renderMap(t: TestContext, node = venueMap()) {
  window.fakeVenueMaps = [];
  document.documentElement.classList.remove('dark');
  const view = render(node);
  t.after(() => {
    view.cleanup();
    document.documentElement.classList.remove('dark');
  });
  return view;
}

async function openAndReady(t: TestContext) {
  const view = renderMap(t);
  await view.act(() => (view.$('button') as HTMLButtonElement).click());
  await until(() => window.fakeVenueMaps.length === 1);
  const [drawn] = window.fakeVenueMaps;
  await view.act(() => drawn.fire('style.load'));
  return { ...view, drawn };
}

const callsTo = (drawn: FakeMap, name: string) => drawn.calls.filter(([call]) => call === name);

describe('VenueMap', () => {
  it('waits to load MapLibre until View Map is clicked, keeping the link to Maps', async (t) => {
    const view = renderMap(t);
    assert.equal(window.fakeVenueMaps.length, 0);
    assert.equal(view.$('button')?.textContent, 'View Map');
    const link = view.$('a') as HTMLAnchorElement;
    assert.equal(link.getAttribute('href'), mapsUrl);
    assert.equal(link.textContent, 'Open in Maps →');

    await view.act(() => (view.$('button') as HTMLButtonElement).click());
    await until(() => window.fakeVenueMaps.length === 1);
    const [drawn] = window.fakeVenueMaps;
    assert.deepEqual(drawn.options.center, [-73.99, 40.72]);
    assert.equal(drawn.options.zoom, 15);
    assert.match(drawn.options.style, /\/positron$/);
    assert.equal(drawn.options.locale['Map.Title'], words.map);

    await view.act(() => drawn.fire('style.load'));
    const [[, , source]] = callsTo(drawn, 'addSource');
    assert.deepEqual(source.data.geometry.coordinates, [-73.99, 40.72]);
    assert.equal(callsTo(drawn, 'addLayer').length, 2);
    assert.equal(document.activeElement?.tagName, 'CANVAS');
  });

  it('goes dark with the page, and keeps its pin', async (t) => {
    const { drawn, act } = await openAndReady(t);
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    assert.match(callsTo(drawn, 'setStyle')[0][1], /\/dark$/);
    await act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'addSource').length, 2);
  });

  it('redraws when the language changes, and resets to the preview for another venue', async (t) => {
    const { drawn, root, $, act } = await openAndReady(t);
    await act(() => root.render(venueMap({ label: 'Mapa de Bowery Ballroom' })));
    await until(() => window.fakeVenueMaps.length === 2);
    assert.equal(drawn.removed, true);
    assert.equal(window.fakeVenueMaps[1].options.locale['Map.Title'], 'Mapa de Bowery Ballroom');

    await act(() => root.render(venueMap({ latitude: 36.12, longitude: -115.16 })));
    assert.equal(window.fakeVenueMaps[1].removed, true);
    assert.equal($('button')?.textContent, 'View Map');
  });

  it("says so and keeps the Maps link when the library or style can't load", async (t) => {
    t.mock.method(console, 'error', () => {});
    const missing = renderMap(t, venueMap({ script: '/no-such-library.mjs' }));
    await missing.act(() => (missing.$('button') as HTMLButtonElement).click());
    await until(() => missing.$('[role="status"]'));
    assert.equal(missing.$('[role="status"]')?.textContent, words.failed);
    assert.equal(missing.$('a')?.getAttribute('href'), mapsUrl);

    const view = renderMap(t);
    await view.act(() => (view.$('button') as HTMLButtonElement).click());
    await until(() => window.fakeVenueMaps.length === 1);
    await view.act(() => window.fakeVenueMaps[0].fire('error', { error: new Error('No style') }));
    assert.equal(view.$('[role="status"]')?.textContent, words.failed);
    assert.equal(view.$('a')?.getAttribute('href'), mapsUrl);
  });

  it('leaves the map up when only a tile fails after the style has loaded', async (t) => {
    const { drawn, $, act } = await openAndReady(t);
    await act(() => drawn.fire('error', { error: new Error('No tile') }));
    assert.equal($('[role="status"]'), null);
  });
});
