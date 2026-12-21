// The map of the shows, with a stand-in for MapLibre that notes what it's asked to do: the real one
// draws with the computer's graphics and a map from another site. It runs in a browser
// (`pnpm test:browser`), verifying the static preview and the MapLibre upgrade a reader gets.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import {
  pinLayers,
  SHOWS_MAP_FRAMES,
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
} from './shows-map-pins.ts';
import { ShowsMap } from './shows-map.tsx';

interface FakeMap {
  options: MapView & { style: string; locale: Record<string, string> };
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
    flyTo(...args) { this.calls.push(['flyTo', ...args]); }
    jumpTo(...args) { this.calls.push(['jumpTo', ...args]); }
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
const inEachFrame = <T,>(of: (frame: ShowsMapFrame) => T) =>
  Object.fromEntries(SHOWS_MAP_FRAMES.map((frame) => [frame, of(frame)])) as Record<
    ShowsMapFrame,
    T
  >;
/** A picture as the server draws it: at twice its frame's size */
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
const viewsOf = (longitude: number, latitude: number) =>
  inEachFrame((frame): MapView => ({
    center: [longitude, latitude],
    zoom: 9 + SHOWS_MAP_FRAMES.indexOf(frame) / 2,
  }));
const newYork = viewsOf(-73.95, 40.7);
const vegas = viewsOf(-115.15, 36.15);
/** The frame at the width of the page the tests are in */
const frame = SHOWS_MAP_FRAMES.find((name) => matchMedia(showsMapFrames[name].media).matches)!;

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
      { label: 'New York (2)', views: newYork },
      { label: 'Las Vegas (1)', views: vegas },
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
const sources = (view: View) =>
  Array.from(view.$$('source'), (source) => [
    source.getAttribute('media'),
    source.getAttribute('srcset'),
  ]);
const eachFrames = (pictures: Record<ShowsMapFrame, string>) =>
  SHOWS_MAP_FRAMES.map((name) => [showsMapFrames[name].media, `${pictures[name]} 2x`]);

async function renderReady(t: TestContext) {
  const view = renderMap(t);
  await pointer(view, 'pointermove');
  await until(() => window.fakeMaps.length === 1);
  const [drawn] = window.fakeMaps;
  await view.act(() => {
    drawn.fire('style.load');
    drawn.fire('idle');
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
    await view.act(() => view.button(1).click());
    assert.deepEqual(callsTo(drawn, 'flyTo')[0][1], vegas[frame]);
  });

  it("opens MapLibre where each frame's picture was drawn from", async (t) => {
    for (const name of SHOWS_MAP_FRAMES) {
      t.mock.method(window, 'matchMedia', (query: string) => ({
        matches: query === showsMapFrames[name].media,
      }));
      const { drawn } = await renderReady(t);
      assert.deepEqual(drawn.options.center, newYork[name].center);
      assert.equal(drawn.options.zoom, newYork[name].zoom);
    }
  });

  it('opens MapLibre directly at an area when its button is clicked on the preview', async (t) => {
    const view = renderMap(t);
    await view.act(() => view.button(1).click());
    assert.equal(asked(view), true);
    await until(() => window.fakeMaps.length === 1);
    const [drawn] = window.fakeMaps;
    assert.deepEqual(drawn.options.center, vegas[frame].center);
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('idle');
    });
    assert.equal(view.$('img'), null);
    await view.act(() => view.button(0).click());
    assert.deepEqual(callsTo(drawn, 'flyTo')[0][1], newYork[frame]);
  });

  it('honors an area picked after the style arrives without recentering on a theme change', async (t) => {
    const view = renderMap(t);
    await pointer(view, 'pointermove');
    await until(() => window.fakeMaps.length === 1);
    const [drawn] = window.fakeMaps;
    await view.act(() => drawn.fire('style.load'));
    await view.act(() => view.button(1).click());
    await view.act(() => drawn.fire('idle'));
    assert.deepEqual(
      callsTo(drawn, 'jumpTo').map((call) => call[1]),
      [vegas[frame]]
    );
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    await view.act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'jumpTo').length, 1);
    assert.equal(callsTo(drawn, 'flyTo').length, 0);
  });

  it("has the middle of the picture in the middle of its frame, at the picture's own size", async (t) => {
    const view = renderMap(t);
    const image = view.$('img') as HTMLImageElement;
    await image.decode();
    const { width, height } = showsMapFrames[frame];
    assert.deepEqual([image.naturalWidth, image.naturalHeight], [width, height]);
    const shown = image.getBoundingClientRect();
    const around = image.closest('picture')!.getBoundingClientRect();
    assert.deepEqual([shown.width, shown.height], [width, height]);
    assert.ok(around.width <= width);
    assert.ok(Math.abs(shown.left + shown.right - around.left - around.right) < 1);
    assert.ok(Math.abs(shown.top + shown.bottom - around.top - around.bottom) < 1);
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
      retried.fire('idle');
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
