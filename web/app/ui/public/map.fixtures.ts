import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import type { TestContext } from 'remix/test';

// A stand-in for MapLibre that notes what it's asked to do: the real one draws with the computer's
// graphics and a map from another site.

interface FakeMap {
  options: {
    style: string;
    center: [longitude: number, latitude: number];
    zoom: number;
    locale: Record<string, string>;
  };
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
    calls = []; handlers = []; removed = false;
    touchZoomRotate = { disableRotation() {} };
    constructor(options) {
      this.options = options;
      this.canvas = options.container.appendChild(document.createElement('canvas'));
      this.canvas.tabIndex = 0;
      window.fakeMaps.push(this);
      for (const name of ['addSource', 'addLayer', 'setStyle', 'flyTo', 'jumpTo', 'easeTo']) {
        this[name] = (...args) => { this.calls.push([name, ...args]); };
      }
    }
    on(type, ...rest) { this.handlers.push([type, rest.at(-1)]); }
    fire(type, event = {}) {
      for (const [name, handler] of this.handlers) if (name === type) handler(event);
    }
    remove() { this.removed = true; }
    getCanvas() { return this.canvas; }
    getSource() { return { setData: (data) => this.calls.push(['setData', data]), getClusterExpansionZoom: async () => 11 }; }
    addControl() {}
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
export const library = {
  script: URL.createObjectURL(new Blob([fakeLibrary], { type: 'text/javascript' })),
  stylesheet: 'data:text/css,',
};

export const mapWords = {
  attribution: '© OpenStreetMap contributors',
  openMapTiles: '© OpenMapTiles',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  close: 'Close',
  credits: 'Map credits',
  scroll: 'Use Ctrl + scroll',
  scrollOnMac: 'Use ⌘ + scroll',
  twoFingers: 'Use two fingers',
};

export async function until(done: () => unknown) {
  for (let tries = 0; !done(); tries++) {
    assert.ok(tries < 200, `Waited too long for ${done}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

export function renderMap(t: TestContext, node: Parameters<typeof render>[0], dark = false) {
  window.fakeMaps = [];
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
export const pointer = (view: View, type: string, init: PointerEventInit = {}) =>
  view.act(() =>
    view
      .$('img')!
      .dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: 'mouse', isPrimary: true, ...init })
      )
  );

/** Long enough for a mouse that's still over the preview to be resting on it */
export const rested = () => new Promise((resolve) => setTimeout(resolve, 200));

/** The map is in the page from when it's asked for, hidden under the preview until it's drawn. */
export const asked = (view: View) => view.$('[inert]') !== null;

/** The map MapLibre was asked for, once it has loaded */
export async function drawnMap() {
  await until(() => window.fakeMaps.length === 1);
  return window.fakeMaps[0];
}

/** Has the map drawn all there is on it */
export const finish = (view: View, drawn: FakeMap) =>
  view.act(() => {
    drawn.fire('style.load');
    drawn.fire('idle');
  });

export async function renderReady(t: TestContext, node: Parameters<typeof render>[0]) {
  const view = renderMap(t, node);
  await pointer(view, 'pointermove');
  const drawn = await drawnMap();
  await finish(view, drawn);
  return { ...view, drawn };
}

export const callsTo = (drawn: FakeMap, name: string) =>
  drawn.calls.filter(([call]) => call === name);
