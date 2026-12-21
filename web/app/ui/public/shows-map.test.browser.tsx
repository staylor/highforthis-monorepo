// The map of the shows, with a stand-in for MapLibre that notes what it's asked to do: the real one
// draws with the computer's graphics and a map from another site. It runs in a browser
// (`pnpm test:browser`), verifying the static preview and the MapLibre upgrade a reader gets.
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
  export class Map {
    calls = []; handlers = {}; removed = false;
    touchZoomRotate = { disableRotation() {} };
    constructor(options) {
      this.options = options;
      this.canvas = options.container.appendChild(document.createElement('canvas'));
      this.canvas.tabIndex = 0;
      window.fakeMaps.push(this);
    }
    on(type, ...rest) { this.handlers[type] = rest.at(-1); }
    fire(type, event = {}) { this.handlers[type]?.(event); }
    remove() { this.removed = true; }
    getCanvas() { return this.canvas; }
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
      document.body.append(this.element);
      return this;
    }
    getElement() { return this.element; }
    on(type, closed) { this.closed = closed; }
    remove() { this.element.remove(); this.closed(); }
  }
`;
const script = URL.createObjectURL(new Blob([fakeLibrary], { type: 'text/javascript' }));
const stylesheet = 'data:text/css,';
const svg = (fill: string) =>
  'data:image/svg+xml,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"><rect fill="${fill}"/></svg>`);
const preview = {
  light: { mobile: svg('#eee'), desktop: svg('#fff') },
  dark: { mobile: svg('#111'), desktop: svg('#000') },
};

const words = {
  map: 'Map of the shows',
  areas: 'Areas',
  attribution: '© OpenStreetMap contributors',
  openMapTiles: '© OpenMapTiles',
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

const map = (props: { script?: string; label?: string; dark?: boolean } = {}) => (
  <ShowsMap
    library={{ script: props.script ?? script, stylesheet }}
    preview={preview}
    dark={props.dark}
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

function renderMap(t: TestContext, node = map(), dark = false) {
  window.fakeMaps = [];
  document.documentElement.classList.toggle('dark', dark);
  const view = render(node);
  t.after(() => {
    view.cleanup();
    document.documentElement.classList.remove('dark');
  });
  const button = (index: number) => view.$$('button')[index] as HTMLButtonElement;
  return { ...view, button };
}

type View = ReturnType<typeof renderMap>;

const pointer = (view: View, type: string, init: PointerEventInit = {}) =>
  view.act(() =>
    view
      .$('img')!
      .dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: 'mouse', isPrimary: true, ...init })
      )
  );

const asked = (view: View) => view.$('[inert]') !== null;

async function renderReady(t: TestContext) {
  const view = renderMap(t);
  await pointer(view, 'pointermove');
  await until(() => window.fakeMaps.length === 1);
  const [drawn] = window.fakeMaps;
  await view.act(() => {
    drawn.fire('style.load');
    drawn.fire('load');
  });
  return { ...view, drawn };
}

const pin = (properties: object) => ({
  features: [{ geometry: { type: 'Point', coordinates: [-115.16, 36.12] }, properties }],
});
const callsTo = (drawn: FakeMap, name: string) => drawn.calls.filter(([call]) => call === name);

describe('ShowsMap', () => {
  it('shows the server-rendered preview until interacted with, then upgrades to MapLibre', async (t) => {
    const view = renderMap(t);
    assert.equal(asked(view), false);
    assert.equal(view.$('img')?.getAttribute('src'), preview.light.desktop);
    assert.equal(view.$('source')?.getAttribute('srcset'), preview.light.mobile);
    assert.equal(view.$('img')?.getAttribute('alt'), words.map);
    assert.ok(view.$('a[href="https://www.openstreetmap.org/copyright"]'));
    assert.equal(view.$('a[href="https://openmaptiles.org/"]')?.textContent, words.openMapTiles);

    // Toggling dark mode swaps both the mobile and desktop previews
    document.documentElement.classList.add('dark');
    await until(() => view.$('img')?.getAttribute('src') === preview.dark.desktop);
    assert.equal(view.$('source')?.getAttribute('srcset'), preview.dark.mobile);
    document.documentElement.classList.remove('dark');
    await until(() => view.$('img')?.getAttribute('src') === preview.light.desktop);

    // Touch-scrolling over the preview doesn't start MapLibre, nor does clicking attribution links
    await pointer(view, 'pointerdown', { pointerType: 'touch' });
    await pointer(view, 'pointermove', { pointerType: 'touch' });
    const credit = view.$('a[href="https://openmaptiles.org/"]') as HTMLElement;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    credit.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await view.act(() => credit.dispatchEvent(click));
    assert.equal(asked(view), false);

    // A pointer moving over the map upgrades it, keeping the preview until load
    await pointer(view, 'pointermove');
    assert.equal(asked(view), true);
    await until(() => window.fakeMaps.length === 1);
    assert.ok(view.$('img'));
    const [drawn] = window.fakeMaps;
    assert.deepEqual(drawn.options.bounds, newYork);
    assert.match(drawn.options.style, /\/positron$/);
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('load');
    });
    assert.equal(view.$('img'), null);
    await view.act(() => view.button(1).click());
    assert.deepEqual(callsTo(drawn, 'fitBounds')[0][1], vegas);
  });

  it('opens MapLibre directly at an area when its button is clicked on the preview', async (t) => {
    const view = renderMap(t);
    await view.act(() => view.button(1).click());
    assert.equal(asked(view), true);
    await until(() => window.fakeMaps.length === 1);
    const [drawn] = window.fakeMaps;
    assert.deepEqual(drawn.options.bounds, vegas);
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('load');
    });
    assert.equal(view.$('img'), null);
    await view.act(() => view.button(0).click());
    assert.deepEqual(callsTo(drawn, 'fitBounds')[0][1], newYork);
  });

  it('honors an area picked after the style arrives without recentering on a theme change', async (t) => {
    const view = renderMap(t);
    await pointer(view, 'pointermove');
    await until(() => window.fakeMaps.length === 1);
    const [drawn] = window.fakeMaps;
    await view.act(() => drawn.fire('style.load'));
    await view.act(() => view.button(1).click());
    await view.act(() => drawn.fire('load'));
    assert.deepEqual(
      callsTo(drawn, 'fitBounds').map((call) => call[1]),
      [vegas]
    );
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    await view.act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'fitBounds').length, 1);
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
    const { drawn, root, act } = await renderReady(t);
    await act(() => root.render(map({ label: 'Mapa de los conciertos' })));
    await until(() => window.fakeMaps.length === 2);
    assert.equal(drawn.removed, true);
    assert.equal(window.fakeMaps[1].options.locale['Map.Title'], 'Mapa de los conciertos');
  });

  it('keeps the static preview when MapLibre fails, retries on click, and shows an error when the preview fails too', async (t) => {
    t.mock.method(console, 'error', () => {});
    const missing = renderMap(t, map({ script: '/no-such-library.mjs' }));
    await pointer(missing, 'pointermove');
    await until(() => !asked(missing));
    assert.equal(missing.$('img')?.getAttribute('src'), preview.light.desktop);
    assert.equal(missing.$('[role="status"]'), null);

    const view = renderMap(t);
    await pointer(view, 'pointermove');
    await until(() => window.fakeMaps.length === 1);
    const [failed] = window.fakeMaps;
    await view.act(() => failed.fire('error', { error: new Error('No style') }));
    assert.ok(view.$('img'));
    assert.equal(asked(view), false);
    assert.equal(failed.removed, true);

    // Clicking the preview retries MapLibre
    await view.act(() => view.$('img')!.click());
    await until(() => window.fakeMaps.length === 2);
    const [, retried] = window.fakeMaps;
    await view.act(() => {
      retried.fire('style.load');
      retried.fire('load');
    });
    assert.equal(view.$('img'), null);

    // A missing preview still gives MapLibre a chance to show the map.
    const unavailable = renderMap(t);
    await unavailable.act(() => unavailable.$('img')?.dispatchEvent(new Event('error')));
    await until(() => window.fakeMaps.length === 1);
    assert.equal(unavailable.$('[role="status"]'), null);
    await unavailable.act(() => window.fakeMaps[0].fire('error', { error: new Error('No style') }));
    assert.equal(unavailable.$('[role="status"]')?.textContent, words.failed);
    assert.equal(unavailable.$$('button').length, 0);
  });

  it('leaves the map up when only a piece of it is missing', async (t) => {
    const { drawn, $, act } = await renderReady(t);
    await act(() => drawn.fire('error', { error: new Error('No tile') }));
    assert.equal($('[role="status"]'), null);
    assert.equal($('img'), null);
  });
});
