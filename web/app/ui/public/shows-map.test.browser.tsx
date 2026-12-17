// The map of the shows, with a stand-in for MapLibre that notes what it's asked to do: the real one
// draws with the computer's graphics and a map from another site. It runs in a browser
// (`pnpm test:browser`), since the library and its styles load once the page is there.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { ShowsMap } from './shows-map.tsx';

interface FakeMap {
  options: { style: string; bounds: number[]; locale: Record<string, string> };
  calls: [name: string, ...args: any[]][];
  removed: boolean;
  fire(type: string, event?: object): void;
}

declare global {
  interface Window {
    fakeMaps: FakeMap[];
  }
}

const fakeLibrary = `
  const canvas = document.createElement('canvas');
  canvas.tabIndex = 0;
  export class Map {
    calls = []; handlers = {}; removed = false;
    touchZoomRotate = { disableRotation() {} };
    constructor(options) { this.options = options; window.fakeMaps.push(this); }
    on(type, ...rest) { this.handlers[type] = rest.at(-1); }
    fire(type, event = {}) { this.handlers[type](event); }
    remove() { this.removed = true; }
    getCanvas() { return canvas; }
    getSource() { return { getClusterExpansionZoom: async () => 11 }; }
    addControl() {}
    addSource(...args) { this.calls.push(['addSource', ...args]); }
    addLayer(...args) { this.calls.push(['addLayer', ...args]); }
    setStyle(...args) { this.calls.push(['setStyle', ...args]); }
    fitBounds(...args) { this.calls.push(['fitBounds', ...args]); }
    easeTo(...args) { this.calls.push(['easeTo', ...args]); }
  }
  export class NavigationControl {}
  export class Popup {
    setLngLat() { return this; }
    setDOMContent(card) { this.card = card; return this; }
    addTo(map) {
      map.calls.push(['card', this.card]);
      this.element = document.createElement('div');
      this.element.append(this.card);
      document.body.append(canvas, this.element);
      return this;
    }
    getElement() { return this.element; }
    on(type, closed) { this.closed = closed; }
    remove() { this.element.remove(); this.closed(); }
  }
`;
const script = URL.createObjectURL(new Blob([fakeLibrary], { type: 'text/javascript' }));
const stylesheet = 'data:text/css,';

const words = {
  map: 'Map of the shows',
  areas: 'Areas',
  failed: "The map couldn't load.",
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  close: 'Close',
  credits: 'Map credits',
  scroll: 'Use Ctrl + scroll',
  scrollOnMac: 'Use ⌘ + scroll',
  twoFingers: 'Use two fingers',
};
const newYork: [number, number, number, number] = [-74, 40.6, -73.9, 40.8];
const vegas: [number, number, number, number] = [-115.2, 36.1, -115.1, 36.2];

const map = (props: { script?: string; label?: string } = {}) => (
  <ShowsMap
    library={{ script: props.script ?? script, stylesheet }}
    venues={[
      {
        name: 'Sphere',
        href: '/venue/sphere',
        place: 'Las Vegas, NV',
        latitude: 36.12,
        longitude: -115.16,
        shows: [{ date: '04/08', name: '<b>Wilco</b>', href: '/shows/s1' }],
      },
    ]}
    areas={[
      { label: 'New York (2)', bounds: newYork },
      { label: 'Las Vegas (1)', bounds: vegas },
    ]}
    words={{ ...words, map: props.label ?? words.map }}
  />
);

async function until(done: () => unknown) {
  for (let tries = 0; !done(); tries++) {
    assert.ok(tries < 200, `Waited too long for ${done}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function renderMap(t: TestContext, node = map()) {
  window.fakeMaps = [];
  document.documentElement.classList.remove('dark');
  const view = render(node);
  t.after(() => {
    view.cleanup();
    document.documentElement.classList.remove('dark');
  });
  const button = (index: number) => view.$$('button')[index] as HTMLButtonElement;
  return { ...view, button };
}

async function renderReady(t: TestContext) {
  const view = renderMap(t);
  await until(() => window.fakeMaps.length === 1);
  const [drawn] = window.fakeMaps;
  await view.act(() => drawn.fire('style.load'));
  return { ...view, drawn };
}

const pin = (properties: object) => ({
  features: [{ geometry: { type: 'Point', coordinates: [-115.16, 36.12] }, properties }],
});
const callsTo = (drawn: FakeMap, name: string) => drawn.calls.filter(([call]) => call === name);

describe('ShowsMap', () => {
  it('opens at the first area, and goes to another once the map is there', async (t) => {
    const { button, act } = renderMap(t);
    assert.equal(button(1).disabled, true);
    await until(() => window.fakeMaps.length === 1);
    const [drawn] = window.fakeMaps;
    assert.deepEqual(drawn.options.bounds, newYork);
    assert.match(drawn.options.style, /\/positron$/);
    await act(() => drawn.fire('style.load'));
    assert.equal(button(1).disabled, false);
    await act(() => button(1).click());
    assert.deepEqual(callsTo(drawn, 'fitBounds')[0][1], vegas);
  });

  it("opens a venue's card from its pin, with links to it and its shows", async (t) => {
    const { drawn } = await renderReady(t);
    const [[, , source]] = callsTo(drawn, 'addSource');
    assert.deepEqual(source.data.features[0].properties, { index: 0, name: 'Sphere', shows: 1 });
    drawn.fire('click', pin({ index: 0 }));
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
    const { drawn } = await renderReady(t);
    drawn.fire('click', pin({ index: 0 }));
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
    const { drawn } = await renderReady(t);
    drawn.fire('click', pin({ cluster: true, cluster_id: 1 }));
    await until(() => callsTo(drawn, 'easeTo').length === 1);
    assert.deepEqual(callsTo(drawn, 'easeTo')[0][1], { center: [-115.16, 36.12], zoom: 11.5 });
    assert.equal(callsTo(drawn, 'card').length, 0);
  });

  it('goes dark with the page, and keeps its pins', async (t) => {
    const { drawn, act } = await renderReady(t);
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    assert.match(callsTo(drawn, 'setStyle')[0][1], /\/dark$/);
    await act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'addSource').length, 2);
  });

  it('draws another map when the language changes, and takes the first away', async (t) => {
    const { drawn, root } = await renderReady(t);
    root.render(map({ label: 'Mapa de los conciertos' }));
    await until(() => window.fakeMaps.length === 2);
    assert.equal(drawn.removed, true);
    assert.equal(window.fakeMaps[1].options.locale['Map.Title'], 'Mapa de los conciertos');
  });

  it("says so when the library or the map can't load", async (t) => {
    t.mock.method(console, 'error', () => {});
    const missing = renderMap(t, map({ script: '/no-such-library.mjs' }));
    await until(() => missing.$('[role="status"]'));
    assert.equal(missing.$('[role="status"]')?.textContent, words.failed);
    assert.equal(missing.$$('button').length, 0);

    const { $, act } = renderMap(t);
    await until(() => window.fakeMaps.length === 1);
    await act(() => window.fakeMaps[0].fire('error', { error: new Error('No style') }));
    assert.equal($('[role="status"]')?.textContent, words.failed);
  });

  it('leaves the map up when only a piece of it is missing', async (t) => {
    const { drawn, $, act } = await renderReady(t);
    await act(() => drawn.fire('error', { error: new Error('No tile') }));
    assert.equal($('[role="status"]'), null);
  });
});
