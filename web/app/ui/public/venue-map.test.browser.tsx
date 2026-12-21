// A venue's map, with a stand-in for MapLibre that notes what it's asked to do. It runs in a
// browser (`pnpm test:browser`), verifying the static preview and the deferred MapLibre upgrade.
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
  export class Map {
    calls = []; handlers = {}; removed = false;
    touchZoomRotate = { disableRotation() {} };
    constructor(options) { this.options = options; window.fakeVenueMaps.push(this); }
    on(type, ...rest) { this.handlers[type] = rest.at(-1); }
    fire(type, event = {}) { this.handlers[type]?.(event); }
    remove() { this.removed = true; }
    addControl() {}
    addSource(...args) { this.calls.push(['addSource', ...args]); }
    addLayer(...args) { this.calls.push(['addLayer', ...args]); }
    setStyle(...args) { this.calls.push(['setStyle', ...args]); }
  }
  export class NavigationControl {}
`;
const script = URL.createObjectURL(new Blob([fakeLibrary], { type: 'text/javascript' }));
const stylesheet = 'data:text/css,';
const blankPreview =
  'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>');
const darkPreview =
  'data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>');

const words = {
  map: 'Map of Bowery Ballroom',
  attribution: '© OpenStreetMap contributors',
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
  props: {
    script?: string;
    label?: string;
    latitude?: number;
    longitude?: number;
    preview?: { light: string; dark: string };
    dark?: boolean;
  } = {}
) => (
  <VenueMap
    library={{ script: props.script ?? script, stylesheet }}
    latitude={props.latitude ?? 40.72}
    longitude={props.longitude ?? -73.99}
    preview={props.preview ?? { light: blankPreview, dark: darkPreview }}
    dark={props.dark}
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

function renderMap(t: TestContext, node = venueMap(), dark = false) {
  window.fakeVenueMaps = [];
  document.documentElement.classList.toggle('dark', dark);
  // Simulate a fresh cold page load with no prior user activation
  const originalActivation = Object.getOwnPropertyDescriptor(Navigator.prototype, 'userActivation');
  Object.defineProperty(navigator, 'userActivation', {
    configurable: true,
    value: { hasBeenActive: false, isActive: false },
  });
  const view = render(node);
  t.after(() => {
    view.cleanup();
    document.documentElement.classList.remove('dark');
    if (originalActivation) {
      Object.defineProperty(Navigator.prototype, 'userActivation', originalActivation);
    }
    delete (navigator as { userActivation?: unknown }).userActivation;
  });
  return view;
}

async function wakeAndReady(t: TestContext) {
  const view = renderMap(t);
  await view.act(() => window.dispatchEvent(new Event('pointermove')));
  await until(() => window.fakeVenueMaps.length === 1);
  const [drawn] = window.fakeVenueMaps;
  await view.act(() => {
    drawn.fire('style.load');
    drawn.fire('load');
  });
  return { ...view, drawn };
}

const callsTo = (drawn: FakeMap, name: string) => drawn.calls.filter(([call]) => call === name);

describe('VenueMap', () => {
  it('shows the server-rendered preview until interaction, then seamlessly upgrades to MapLibre', async (t) => {
    const view = renderMap(t);
    assert.equal(window.fakeVenueMaps.length, 0);
    const img = view.$('img') as HTMLImageElement;
    assert.equal(img.getAttribute('src'), blankPreview);
    assert.equal(img.getAttribute('alt'), words.map);
    assert.ok(view.$('a[href="https://www.openstreetmap.org/copyright"]'));
    assert.equal(view.$(`a[href="${mapsUrl}"]`)?.textContent, 'Open in Maps →');

    // Toggling dark mode before MapLibre loads swaps the preview image
    document.documentElement.classList.add('dark');
    await until(() => view.$('img')?.getAttribute('src') === darkPreview);
    document.documentElement.classList.remove('dark');
    await until(() => view.$('img')?.getAttribute('src') === blankPreview);

    // First interaction starts MapLibre while keeping the preview visible until the first frame
    await view.act(() => window.dispatchEvent(new Event('pointermove')));
    await until(() => window.fakeVenueMaps.length === 1);
    assert.ok(view.$('img'));
    const [drawn] = window.fakeVenueMaps;
    assert.deepEqual(drawn.options.center, [-73.99, 40.72]);
    assert.equal(drawn.options.zoom, 15);
    assert.match(drawn.options.style, /\/positron$/);
    assert.equal(drawn.options.locale['Map.Title'], words.map);

    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('load');
    });
    assert.equal(view.$('img'), null);
    const [[, , source]] = callsTo(drawn, 'addSource');
    assert.deepEqual(source.data.geometry.coordinates, [-73.99, 40.72]);
    assert.equal(callsTo(drawn, 'addLayer').length, 2);
  });

  it('starts on the preview of the theme the server was told, and follows the page from there', async (t) => {
    // The page is in the dark, as the server knew: the light preview is never asked for
    const view = renderMap(t, venueMap({ dark: true }), true);
    const sources: (string | null)[] = [];
    const watching = new MutationObserver(() => sources.push(view.$('img')!.getAttribute('src')));
    watching.observe(view.$('img')!, { attributes: true, attributeFilter: ['src'] });
    t.after(() => watching.disconnect());
    assert.equal(view.$('img')?.getAttribute('src'), darkPreview);
    await view.act(() => {});
    assert.deepEqual(sources, []);

    // The server was told wrong, as when the cookie has gone: the page is right
    const stale = renderMap(t, venueMap({ dark: true }));
    await until(() => stale.$('img')?.getAttribute('src') === blankPreview);
  });

  it('tries the other theme after a preview fails', async (t) => {
    const view = renderMap(t);
    await view.act(() => view.$('img')?.dispatchEvent(new Event('error')));
    assert.equal(view.$('img'), null);
    document.documentElement.classList.add('dark');
    await until(() => view.$('img')?.getAttribute('src') === darkPreview);
  });

  it('goes dark with the page, and keeps its pin', async (t) => {
    const { drawn, act } = await wakeAndReady(t);
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    assert.match(callsTo(drawn, 'setStyle')[0][1], /\/dark$/);
    await act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'addSource').length, 2);
  });

  it('redraws when the language or venue changes, and removes the previous map', async (t) => {
    const { drawn, root, act, $ } = await wakeAndReady(t);
    await act(() => root.render(venueMap({ label: 'Mapa de Bowery Ballroom' })));
    await until(() => window.fakeVenueMaps.length === 2);
    assert.equal(drawn.removed, true);
    await act(() => drawn.fire('idle'));
    assert.ok($('img'));
    assert.equal(window.fakeVenueMaps[1].options.locale['Map.Title'], 'Mapa de Bowery Ballroom');

    await act(() => root.render(venueMap({ latitude: 36.12, longitude: -115.16 })));
    await until(() => window.fakeVenueMaps.length === 3);
    assert.equal(window.fakeVenueMaps[1].removed, true);
    assert.deepEqual(window.fakeVenueMaps[2].options.center, [-115.16, 36.12]);
  });

  it("stays on the static preview when MapLibre or the style can't load", async (t) => {
    t.mock.method(console, 'error', () => {});
    const missing = renderMap(t, venueMap({ script: '/no-such-library.mjs' }));
    await missing.act(() => window.dispatchEvent(new Event('scroll')));
    await until(() => missing.$('img') !== null);
    assert.equal(missing.$('img')?.getAttribute('src'), blankPreview);
    assert.ok(missing.$(`a[href="${mapsUrl}"]`));

    const view = renderMap(t);
    await view.act(() => window.dispatchEvent(new Event('keydown')));
    await until(() => window.fakeVenueMaps.length === 1);
    await view.act(() => window.fakeVenueMaps[0].fire('error', { error: new Error('No style') }));
    assert.ok(view.$('img'));
    assert.ok(view.$(`a[href="${mapsUrl}"]`));
  });

  it('leaves the interactive map up when only a tile fails after loading', async (t) => {
    const { drawn, $, act } = await wakeAndReady(t);
    await act(() => drawn.fire('error', { error: new Error('No tile') }));
    assert.equal($('img'), null);
  });
});
