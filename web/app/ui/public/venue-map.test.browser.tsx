// A venue's map, with a stand-in for MapLibre. It runs in a browser (`pnpm test:browser`), verifying
// what every map on the site does (map.tsx): the static preview and the MapLibre upgrade a reader who
// goes to use the map gets.
import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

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
import type { loadMapLibre } from './map.tsx';
import { VenueMap } from './venue-map.tsx';

const blankPreview =
  'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"/>');
const darkPreview =
  'data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>');
const words = { ...mapWords, map: 'Map of Bowery Ballroom', openInMaps: 'Open in Maps' };
const mapsUrl = 'https://maps.apple.com/?q=Bowery+Ballroom&ll=40.72%2C-73.99&z=18';

const venueMap = (
  props: {
    script?: string;
    label?: string;
    latitude?: number;
    longitude?: number;
    dark?: boolean;
    pictures?: boolean;
  } = {}
) => (
  <VenueMap
    library={{ ...library, script: props.script ?? library.script }}
    latitude={props.latitude ?? 40.72}
    longitude={props.longitude ?? -73.99}
    preview={props.pictures === false ? undefined : { light: blankPreview, dark: darkPreview }}
    dark={props.dark}
    mapsUrl={mapsUrl}
    words={{ ...words, map: props.label ?? words.map }}
  />
);

describe('VenueMap', () => {
  it('shows the preview until the map is gone to, then seamlessly upgrades to MapLibre', async (t) => {
    const view = renderMap(t, venueMap());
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
    // on it on the way down the page, or a mouse that crosses it
    await view.act(() => {
      for (const type of ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll']) {
        window.dispatchEvent(new Event(type));
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
    });
    await pointer(view, 'pointerdown', { pointerType: 'touch' });
    await pointer(view, 'pointermove', { pointerType: 'touch' });
    await rested();
    await pointer(view, 'pointermove');
    await pointer(view, 'pointerleave');
    await rested();
    assert.equal(asked(view), false);

    // A mouse that rests on it starts MapLibre, and the preview stays until the first frame
    await pointer(view, 'pointermove');
    await rested();
    assert.equal(asked(view), true);
    await drawnMap();
    assert.ok(view.$('img'));
    const [drawn] = window.fakeMaps;
    assert.deepEqual(drawn.options.center, [-73.99, 40.72]);
    assert.equal(drawn.options.zoom, 15);
    assert.match(drawn.options.style, /\/positron$/);
    assert.equal(drawn.options.locale['Map.Title'], words.map);

    await finish(view, drawn);
    assert.equal(view.$('img'), null);
    const [[, , source]] = callsTo(drawn, 'addSource');
    assert.deepEqual(source.data.geometry.coordinates, [-73.99, 40.72]);
    assert.equal(callsTo(drawn, 'addLayer').length, 2);
  });

  it('draws the map at once for a tap, a pressed mouse, a second finger, or the keyboard, which it takes to the map', async (t) => {
    const tapped = renderMap(t, venueMap());
    await tapped.act(() => tapped.$('img')!.click());
    assert.equal(asked(tapped), true);
    await drawnMap();

    const pressed = renderMap(t, venueMap());
    await pointer(pressed, 'pointerdown');
    assert.equal(asked(pressed), true);
    await drawnMap();

    const pinched = renderMap(t, venueMap());
    await pointer(pinched, 'pointerdown', { pointerType: 'touch', isPrimary: false });
    assert.equal(asked(pinched), true);
    await drawnMap();

    const view = renderMap(t, venueMap());
    const credit = view.$('a[href="https://www.openstreetmap.org/copyright"]') as HTMLElement;
    await view.act(() => credit.focus());
    assert.equal(document.activeElement, credit);
    assert.equal(asked(view), true);
    const drawn = await drawnMap();
    await finish(view, drawn);
    // The credit went with the preview
    await until(() => document.activeElement === view.$('canvas'));
  });

  it('keeps the preview when the mouse rests on a credit and clicks it', async (t) => {
    const view = renderMap(t, venueMap());
    const credit = view.$('a[href="https://openmaptiles.org/"]') as HTMLAnchorElement;
    const mouse = { bubbles: true, pointerType: 'mouse' };
    await pointer(view, 'pointermove');
    await view.act(() => credit.dispatchEvent(new PointerEvent('pointermove', mouse)));
    await rested();
    assert.equal(asked(view), false);

    await view.act(() => {
      credit.dispatchEvent(new PointerEvent('pointerdown', mouse));
      // A mouse press focuses the link before the browser sends the click.
      credit.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      credit.addEventListener('click', (event) => event.preventDefault(), { once: true });
      credit.click();
    });
    assert.equal(asked(view), false);
  });

  it('has only the link for a venue whose map has no pictures yet', async (t) => {
    const view = renderMap(t, venueMap({ pictures: false }));
    await view.act(() => {});
    assert.equal(view.$('img'), null);
    assert.equal(view.$('a[href*="openstreetmap"]'), null);
    assert.equal(view.$(`a[href="${mapsUrl}"]`)?.textContent, 'Open in Maps →');
    document.documentElement.classList.add('dark');
    await rested();
    assert.equal(view.$('img'), null);
    assert.equal(asked(view), false);
  });

  it("hides the map when its preview had failed before the page's scripts were there", async (t) => {
    // As the picture is when the browser was refused it before the page hydrated
    const { complete, naturalWidth } = Object.getOwnPropertyDescriptors(HTMLImageElement.prototype);
    Object.defineProperties(HTMLImageElement.prototype, {
      complete: { ...complete, get: () => true },
      naturalWidth: { ...naturalWidth, get: () => 0 },
    });
    t.after(() => Object.defineProperties(HTMLImageElement.prototype, { complete, naturalWidth }));
    const view = renderMap(t, venueMap());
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
    const view = renderMap(t, venueMap());
    await view.act(() => view.$('img')?.dispatchEvent(new Event('error')));
    assert.equal(view.$('img'), null);
    document.documentElement.classList.add('dark');
    await until(() => view.$('img')?.getAttribute('src') === darkPreview);
  });

  it('goes dark with the page, and keeps its pin', async (t) => {
    const { drawn, act } = await renderReady(t, venueMap());
    document.documentElement.classList.add('dark');
    await until(() => callsTo(drawn, 'setStyle').length === 1);
    assert.match(callsTo(drawn, 'setStyle')[0][1], /\/dark$/);
    await act(() => drawn.fire('style.load'));
    assert.equal(callsTo(drawn, 'addSource').length, 2);
  });

  it('redraws when the language or venue changes, and removes the previous map', async (t) => {
    const { drawn, root, act, $ } = await renderReady(t, venueMap());
    await act(() => root.render(venueMap({ label: 'Mapa de Bowery Ballroom' })));
    // The new preview is shown right away on the same commit, without waiting for the map to mount
    assert.ok($('img'));
    await until(() => window.fakeMaps.length === 2);
    assert.equal(drawn.removed, true);
    await act(() => drawn.fire('idle'));
    assert.ok($('img'));
    assert.equal(window.fakeMaps[1].options.locale['Map.Title'], 'Mapa de Bowery Ballroom');

    await act(() => root.render(venueMap({ latitude: 36.12, longitude: -115.16 })));
    await until(() => window.fakeMaps.length === 3);
    assert.equal(window.fakeMaps[1].removed, true);
    assert.deepEqual(window.fakeMaps[2].options.center, [-115.16, 36.12]);
  });

  it("stays on the static preview when MapLibre or the style can't load, and tries again on a click", async (t) => {
    t.mock.method(console, 'error', () => {});
    const missing = renderMap(t, venueMap({ script: '/no-such-library.mjs' }));
    await pointer(missing, 'pointerdown');
    await until(() => !asked(missing));
    assert.equal(missing.$('img')?.getAttribute('src'), blankPreview);
    assert.ok(missing.$(`a[href="${mapsUrl}"]`));
    // Another venue's is tried when the reader goes to it
    await missing.act(() => missing.root.render(venueMap({ latitude: 36.12, longitude: -115.16 })));
    await pointer(missing, 'pointermove');
    await drawnMap();

    const view = renderMap(t, venueMap());
    await pointer(view, 'pointermove');
    const failed = await drawnMap();
    await view.act(() => failed.fire('error', { error: new Error('No style') }));
    assert.ok(view.$('img'));
    assert.ok(view.$(`a[href="${mapsUrl}"]`));
    assert.equal(asked(view), false);
    assert.equal(failed.removed, true);

    // A mouse still over it or a click on an attribution link doesn't retry. Clicking the preview does.
    await pointer(view, 'pointermove');
    await rested();
    assert.equal(asked(view), false);
    const credit = view.$('a[href="https://openmaptiles.org/"]') as HTMLElement;
    const creditClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    credit.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await view.act(() => credit.dispatchEvent(creditClick));
    assert.equal(asked(view), false);
    await view.act(() => view.$('img')!.click());
    await until(() => window.fakeMaps.length === 2);
    const [, drawn] = window.fakeMaps;
    await finish(view, drawn);
    assert.equal(view.$('img'), null);
  });

  it("draws the map with a gap when a tile doesn't come before its first frame", async (t) => {
    const view = renderMap(t, venueMap());
    await pointer(view, 'pointermove');
    const drawn = await drawnMap();
    await view.act(() => {
      drawn.fire('style.load');
      drawn.fire('error', { error: new Error('No tile'), sourceId: 'planet', tile: {} });
    });
    assert.equal(asked(view), true);
    await view.act(() => drawn.fire('idle'));
    assert.equal(view.$('img'), null);
  });

  it('leaves the interactive map up when only a tile fails after loading', async (t) => {
    const { drawn, $, act } = await renderReady(t, venueMap());
    await act(() => drawn.fire('error', { error: new Error('No tile') }));
    assert.equal($('img'), null);
  });

  it("loads MapLibre's styles once, after a failure too, and keeps them out of the head, which navigation resets", async (t) => {
    // The styles are kept for the page, so this has a copy of the module that hasn't any yet
    const fresh: { loadMapLibre: typeof loadMapLibre } = await import(
      `${new URL('./map.tsx', import.meta.url).href}?styles`
    );
    const before = [...document.adoptedStyleSheets];
    t.after(() => (document.adoptedStyleSheets = before));
    const head = [...document.head.childNodes];
    const button = document.createElement('div');
    button.className = 'maplibregl-ctrl-test';
    document.body.append(button);
    t.after(() => button.remove());

    let response = Promise.withResolvers<Response>();
    const fetched = t.mock.method(window, 'fetch', () => response.promise);
    response.resolve(new Response('', { status: 503 }));
    await assert.rejects(fresh.loadMapLibre(library));

    response = Promise.withResolvers<Response>();
    const resolved: number[] = [];
    const first = fresh.loadMapLibre(library).then(() => resolved.push(1));
    const second = fresh.loadMapLibre(library).then(() => resolved.push(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(resolved, []);
    response.resolve(new Response('.maplibregl-ctrl-test { width: 29px }'));
    await Promise.all([first, second]);
    assert.equal(fetched.mock.calls.length, 2);
    assert.equal(document.adoptedStyleSheets.length, before.length + 1);
    assert.equal(getComputedStyle(button).width, '29px');
    assert.deepEqual([...document.head.childNodes], head);
  });
});
