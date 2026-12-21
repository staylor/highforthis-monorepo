// A venue's map, with a stand-in for MapLibre that notes what it's asked to do. It runs in a
// browser (`pnpm test:browser`), verifying the static preview and the MapLibre upgrade a reader
// who goes to use the map gets.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { loadMapLibre } from './map.ts';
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
    constructor(options) {
      this.options = options;
      this.canvas = options.container.appendChild(document.createElement('canvas'));
      this.canvas.tabIndex = 0;
      window.fakeVenueMaps.push(this);
    }
    getCanvas() { return this.canvas; }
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
  openMapTiles: '© OpenMapTiles',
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
  const view = render(node);
  t.after(() => {
    view.cleanup();
    document.documentElement.classList.remove('dark');
  });
  return view;
}

type View = ReturnType<typeof renderMap>;

/** What a pointer does on the preview: a mouse unless it's said to be a finger. */
const pointer = (view: View, type: string, init: PointerEventInit = {}) =>
  view.act(() =>
    view
      .$('img')!
      .dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: 'mouse', isPrimary: true, ...init })
      )
  );

/** The map is in the page from when it's asked for, hidden under the preview until it's drawn. */
const asked = (view: View) => view.$('[inert]') !== null;

async function wakeAndReady(t: TestContext) {
  const view = renderMap(t);
  await pointer(view, 'pointermove');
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
  it('shows the server-rendered preview until the map is gone to, then seamlessly upgrades to MapLibre', async (t) => {
    const view = renderMap(t);
    assert.equal(asked(view), false);
    const img = view.$('img') as HTMLImageElement;
    assert.equal(img.getAttribute('src'), blankPreview);
    assert.equal(img.getAttribute('alt'), words.map);
    assert.ok(view.$('a[href="https://www.openstreetmap.org/copyright"]'));
    assert.equal(view.$('a[href="https://openmaptiles.org/"]')?.textContent, words.openMapTiles);
    assert.equal(view.$(`a[href="${mapsUrl}"]`)?.textContent, 'Open in Maps →');

    // Toggling dark mode before MapLibre loads swaps the preview image
    document.documentElement.classList.add('dark');
    await until(() => view.$('img')?.getAttribute('src') === darkPreview);
    document.documentElement.classList.remove('dark');
    await until(() => view.$('img')?.getAttribute('src') === blankPreview);

    // What the reader does with the rest of the page isn't for the map, nor is a finger that lands
    // on it on the way down the page
    await view.act(() => {
      for (const type of ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll']) {
        window.dispatchEvent(new Event(type));
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    });
    await pointer(view, 'pointerdown', { pointerType: 'touch' });
    await pointer(view, 'pointermove', { pointerType: 'touch' });
    assert.equal(asked(view), false);

    // A mouse moved over it starts MapLibre, and the preview stays until the first frame
    await pointer(view, 'pointermove');
    assert.equal(asked(view), true);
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

  it('draws the map for a tap, a second finger, or the keyboard, which it takes to the map', async (t) => {
    const tapped = renderMap(t);
    await tapped.act(() => tapped.$('img')!.click());
    assert.equal(asked(tapped), true);
    await until(() => window.fakeVenueMaps.length === 1);

    const pinched = renderMap(t);
    await pointer(pinched, 'pointerdown', { pointerType: 'touch', isPrimary: false });
    assert.equal(asked(pinched), true);
    await until(() => window.fakeVenueMaps.length === 1);

    const view = renderMap(t);
    const credit = view.$('a[href="https://www.openstreetmap.org/copyright"]') as HTMLElement;
    // Clicking an attribution link opens the link without activating MapLibre
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    credit.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await view.act(() => credit.dispatchEvent(click));
    assert.equal(asked(view), false);

    await view.act(() => credit.focus());
    assert.equal(document.activeElement, credit);
    assert.equal(asked(view), true);
    await until(() => window.fakeVenueMaps.length === 1);
    const [drawn] = window.fakeVenueMaps;
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('load');
    });
    // The credit went with the preview
    await until(() => document.activeElement === view.$('canvas'));
  });

  it("hides the map when its preview had failed before the page's scripts were there", async (t) => {
    // As the server's picture is when the browser was refused it before the page hydrated
    const { complete, naturalWidth } = Object.getOwnPropertyDescriptors(HTMLImageElement.prototype);
    Object.defineProperties(HTMLImageElement.prototype, {
      complete: { ...complete, get: () => true },
      naturalWidth: { ...naturalWidth, get: () => 0 },
    });
    t.after(() => Object.defineProperties(HTMLImageElement.prototype, { complete, naturalWidth }));
    const view = renderMap(t);
    await view.act(() => {});
    assert.equal(view.$('img'), null);
    assert.equal(view.$('[hidden]')?.contains(view.$('a[href*="openstreetmap"]')), true);
    assert.ok(view.$(`a[href="${mapsUrl}"]`));

    // If the server sent the wrong theme's preview and that failed, swap to the page's theme instead
    const mismatch = renderMap(t, venueMap({ dark: false }), true);
    await until(() => mismatch.$('img')?.getAttribute('src') === darkPreview);
    assert.equal(mismatch.$('[hidden]'), null);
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

  it("stays on the static preview when MapLibre or the style can't load, and tries again on a click", async (t) => {
    t.mock.method(console, 'error', () => {});
    const missing = renderMap(t, venueMap({ script: '/no-such-library.mjs' }));
    await pointer(missing, 'pointermove');
    await until(() => !asked(missing));
    assert.equal(missing.$('img')?.getAttribute('src'), blankPreview);
    assert.ok(missing.$(`a[href="${mapsUrl}"]`));

    const view = renderMap(t);
    await pointer(view, 'pointermove');
    await until(() => window.fakeVenueMaps.length === 1);
    const [failed] = window.fakeVenueMaps;
    await view.act(() => failed.fire('error', { error: new Error('No style') }));
    assert.ok(view.$('img'));
    assert.ok(view.$(`a[href="${mapsUrl}"]`));
    assert.equal(asked(view), false);
    assert.equal(failed.removed, true);

    // A mouse still over it or a click on an attribution link doesn't retry. Clicking the preview does.
    await pointer(view, 'pointermove');
    assert.equal(asked(view), false);
    const credit = view.$('a[href="https://openmaptiles.org/"]') as HTMLElement;
    const creditClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    credit.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await view.act(() => credit.dispatchEvent(creditClick));
    assert.equal(asked(view), false);
    await view.act(() => view.$('img')!.click());
    await until(() => window.fakeVenueMaps.length === 2);
    const [, drawn] = window.fakeVenueMaps;
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('load');
    });
    assert.equal(view.$('img'), null);
  });

  it("draws the map with a gap when a tile doesn't come before its first frame", async (t) => {
    const view = renderMap(t);
    await pointer(view, 'pointermove');
    await until(() => window.fakeVenueMaps.length === 1);
    const [drawn] = window.fakeVenueMaps;
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('error', { error: new Error('No tile'), sourceId: 'planet', tile: {} });
    });
    assert.equal(asked(view), true);
    await view.act(() => drawn.fire('load'));
    assert.equal(view.$('img'), null);
  });

  it('leaves the interactive map up when only a tile fails after loading', async (t) => {
    const { drawn, $, act } = await wakeAndReady(t);
    await act(() => drawn.fire('error', { error: new Error('No tile') }));
    assert.equal($('img'), null);
  });

  it('waits for an in-flight stylesheet load across concurrent loadMapLibre calls', async (t) => {
    document.getElementById('map-styles')?.remove();
    t.after(() => document.getElementById('map-styles')?.remove());
    const pending = Promise.withResolvers<void>();
    const append = document.head.append.bind(document.head);
    t.mock.method(document.head, 'append', (...nodes: (Node | string)[]) => {
      const style = nodes.find(
        (node): node is HTMLStyleElement =>
          node instanceof HTMLStyleElement && node.id === 'map-styles'
      );
      if (style) {
        // Hold onload so the second caller arrives while #map-styles is already in the DOM
        const finish = style.onload;
        style.onload = null;
        void pending.promise.then(() => finish?.call(style, new Event('load')));
      }
      append(...nodes);
    });

    const resolved: number[] = [];
    const first = loadMapLibre({ script, stylesheet }).then(() => resolved.push(1));
    const second = loadMapLibre({ script, stylesheet }).then(() => resolved.push(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(resolved, []);
    pending.resolve();
    await Promise.all([first, second]);
    assert.deepEqual(resolved.toSorted(), [1, 2]);
  });
});
