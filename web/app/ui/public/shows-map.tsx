import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import {
  followTheme,
  isDark,
  loadMapLibre,
  mapFrame,
  mapLocale,
  PINK,
  styleFor,
  type MapLibrary,
  type MapWords,
} from './map.ts';
import { merge, quietButton, text } from './styles.ts';

/** A venue's pin, and what it opens */
export interface MapVenue {
  name: string;
  href: string;
  place: string;
  latitude: number;
  longitude: number;
  shows: { date: string; name: string; href: string }[];
}

interface ShowsMapPreview {
  light: { mobile: string; desktop: string };
  dark: { mobile: string; desktop: string };
}

interface ShowsMapProps {
  library: MapLibrary;
  venues: MapVenue[];
  /** The parts of the country to go between. The map opens at the first. */
  areas: { label: string; bounds: [number, number, number, number] }[];
  /** Server-rendered OpenFreeMap previews shown until MapLibre draws its first frame. */
  preview: ShowsMapPreview;
  /** Whether the reader's last page was in dark mode, matching the darkMode cookie. */
  dark?: boolean;
  words: MapWords & {
    areas: string;
    attribution: string;
    openMapTiles: string;
    failed: string;
    close: string;
  };
}

const SOURCE = 'venues';
const PINS = 'venue-pins';
const FIT = { padding: 56, maxZoom: 13 };

function link(href: string, words: string) {
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.textContent = words;
  return anchor;
}

/** What a venue's pin opens: its name, where it is, and its shows */
function venueCard({ name, href, place, shows }: MapVenue) {
  const card = document.createElement('div');
  const heading = document.createElement('p');
  heading.append(link(href, name));
  const where = document.createElement('p');
  where.textContent = place;
  const list = document.createElement('ul');
  for (const show of shows) {
    const item = document.createElement('li');
    const date = document.createElement('span');
    date.textContent = show.date;
    item.append(date, link(show.href, show.name));
    list.append(item);
  }
  card.append(heading, where, list);
  return card;
}

const pins = (venues: MapVenue[]) => ({
  type: 'FeatureCollection' as const,
  features: venues.map(({ name, latitude, longitude, shows }, index) => ({
    type: 'Feature' as const,
    properties: { index, name, shows: shows.length },
    geometry: { type: 'Point' as const, coordinates: [longitude, latitude] },
  })),
});

/** Puts the venues on the map. A style brings its own layers, so it's done again after each. */
function addPins(map: MapLibreMap, venues: MapVenue[], dark: boolean) {
  map.addSource(SOURCE, {
    type: 'geojson',
    data: pins(venues),
    // Pins that would be on top of each other are one, with all their shows
    cluster: true,
    clusterRadius: 40,
    clusterMaxZoom: 16,
    clusterProperties: { shows: ['+', ['get', 'shows']] },
  });
  map.addLayer({
    id: PINS,
    type: 'circle',
    source: SOURCE,
    paint: {
      'circle-color': PINK,
      'circle-radius': ['interpolate', ['linear'], ['sqrt', ['get', 'shows']], 1, 13, 10, 28],
      'circle-stroke-color': dark ? '#0a0a0a' : '#fff',
      'circle-stroke-width': 2,
    },
  });
  map.addLayer({
    id: 'venue-counts',
    type: 'symbol',
    source: SOURCE,
    layout: {
      'text-field': ['to-string', ['get', 'shows']],
      'text-font': ['Noto Sans Bold'],
      'text-size': 13,
      'text-allow-overlap': true,
      'text-ignore-placement': true,
    },
    paint: { 'text-color': '#fff' },
  });
  map.addLayer({
    id: 'venue-names',
    type: 'symbol',
    source: SOURCE,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-anchor': 'top',
      'text-offset': [0, 1.5],
      'text-max-width': 9,
    },
    paint: {
      'text-color': dark ? '#fff' : '#171717',
      'text-halo-color': dark ? '#0a0a0a' : '#fff',
      'text-halo-width': 1.5,
    },
  });
}

const bar = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.5rem',
  marginBottom: '1rem',
  // There's no map to move without a script
  '@media (scripting: none)': { display: 'none' },
});
const areaButton = css(merge(quietButton, { '&:disabled': { cursor: 'default', opacity: 0.6 } }));

// The preload, picture and map frame must agree on which fitted view the reader sees.
export const showsMapMedia = { mobile: '(width < 36rem)', desktop: '(width >= 36rem)' } as const;

const box = css({
  position: 'relative',
  overflow: 'hidden',
  width: '100%',
  aspectRatio: '960 / 540',
  [`@media ${showsMapMedia.mobile}` as const]: { aspectRatio: '380 / 500' },
  border: '1px solid var(--card-border)',
  borderRadius: '0.75rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
  contain: 'layout style paint',
  '&[hidden]': { display: 'none' },
});

const previewPicture = css({
  display: 'block',
  width: '100%',
  height: '100%',
});

const previewImage = css({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'contain',
});

const attribution = css({
  position: 'absolute',
  right: 0,
  bottom: 0,
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'flex-end',
  columnGap: '0.5rem',
  maxWidth: '100%',
  padding: '0 0.5rem',
  borderTopLeftRadius: '0.375rem',
  backgroundColor: 'light-dark(rgb(255 255 255 / 0.92), rgb(23 23 23 / 0.92))',
  color: 'light-dark(var(--neutral-900), #fff)',
  ...text.xs,
  '& a': { display: 'flex', alignItems: 'center', minHeight: '1.5rem', color: 'inherit' },
  '& a:hover': { textDecoration: 'underline' },
});

const frame = css(
  merge(mapFrame, {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    border: 'none',
    borderRadius: 0,
    // A card is measured against the map it's on
    containerType: 'size',
    // What a pin opens
    '& .maplibregl-popup-content': {
      // Over a pin in the middle of the map, where it's put when it's pressed
      maxHeight: 'min(16rem, calc(50cqh - 2.75rem))',
      overflowY: 'auto',
      borderRadius: '0.5rem',
      padding: '0.75rem 2rem 0.75rem 0.75rem',
      backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
      color: 'light-dark(var(--neutral-900), #fff)',
      fontFamily: 'inherit',
      ...text.sm,
    },
    '& .maplibregl-popup-content a': { color: 'var(--pink-text)' },
    '& .maplibregl-popup-content a:hover': { textDecoration: 'underline' },
    '& .maplibregl-popup-content p:first-child': { fontWeight: 700 },
    '& .maplibregl-popup-content p:nth-child(2)': { ...text.xs, color: 'var(--muted)' },
    '& .maplibregl-popup-content ul': { display: 'grid', gap: '0.25rem', marginTop: '0.5rem' },
    '& .maplibregl-popup-content li span': {
      marginRight: '0.5rem',
      color: 'var(--muted)',
      fontVariantNumeric: 'tabular-nums',
    },
    '& .maplibregl-popup-close-button': {
      width: '1.75rem',
      height: '1.75rem',
      ...text.lg,
      color: 'var(--muted)',
    },
    '& .maplibregl-popup-tip': {
      borderTopColor: 'light-dark(#fff, var(--surface-dark-elevated))',
      borderBottomColor: 'light-dark(#fff, var(--surface-dark-elevated))',
    },
  })
);
const failure = css({ ...text.sm, color: 'var(--muted)' });

/**
 * The venues with shows coming up, each a pin with how many it has. Renders a crisp server-drawn
 * OpenFreeMap preview immediately (with zero MapLibre JS on initial load), then seamlessly upgrades
 * in place to an interactive MapLibre map once the reader interacts with the map or picks an area.
 * The pins are drawn on a canvas, which a keyboard or screen reader can't get at, so the page lists
 * the same venues under it.
 */
export const ShowsMap = clientEntry(
  import.meta.url,
  function ShowsMap(handle: Handle<ShowsMapProps>) {
    let map: MapLibreMap | undefined;
    let dark = handle.props.dark ?? false;
    let activated = false;
    let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    let previewFailed = false;
    let targetBounds: [number, number, number, number] | undefined;

    function become(next: typeof state) {
      state = next;
      handle.update();
    }

    /** Activates interactive MapLibre; retries after a failure only when explicitly requested. */
    function activate(again = false, bounds?: [number, number, number, number]) {
      if (bounds) {
        targetBounds = bounds;
        // Once constructed, the map can move even while its tiles are loading.
        if (map && (state === 'ready' || state === 'loading')) {
          map.fitBounds(bounds, FIT);
          return;
        }
      }
      if (activated && !(again && state === 'failed')) return;
      activated = true;
      state = 'loading';
      handle.update();
    }

    async function draw(container: HTMLElement, signal: AbortSignal) {
      const { library, venues, areas, words } = handle.props;
      const maplibre = await loadMapLibre(library);
      if (signal.aborted) return;

      const currentDark = isDark();
      const drawn = new maplibre.Map({
        container,
        style: styleFor(currentDark),
        bounds: targetBounds ?? areas[0].bounds,
        fitBoundsOptions: FIT,
        // The page still scrolls with the pointer over the map, or with one finger on it
        cooperativeGestures: true,
        dragRotate: false,
        touchPitch: false,
        locale: mapLocale(words),
      });
      map = drawn;
      drawn.touchZoomRotate.disableRotation();
      drawn.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');

      // The site's switch changes the map with the page
      followTheme(drawn, signal, currentDark, () => {
        if (map === drawn) map = undefined;
      });

      let styled = false;
      const reveal = async () => {
        if (signal.aborted || state !== 'loading') return;
        const focused = container.parentElement?.contains(document.activeElement);
        state = 'ready';
        await handle.update();
        if (focused && !signal.aborted) drawn.getCanvas().focus({ preventScroll: true });
      };

      drawn.on('style.load', () => {
        styled = true;
        addPins(drawn, venues, isDark());
      });
      drawn.on('load', reveal);
      drawn.on('idle', reveal);
      // A tile that doesn't come leaves a gap. Without the style or source there's nothing to see.
      drawn.on('error', (event) => {
        const sourceFailed = 'sourceId' in event && !('tile' in event);
        if (!signal.aborted && state === 'loading' && (!styled || sourceFailed)) {
          console.error(event.error);
          become('failed');
        }
      });

      const canvas = drawn.getCanvas();
      drawn.on('mouseenter', PINS, () => (canvas.style.cursor = 'pointer'));
      drawn.on('mouseleave', PINS, () => (canvas.style.cursor = ''));
      drawn.on('click', PINS, async ({ features }: MapLayerMouseEvent) => {
        const [pin] = features ?? [];
        if (pin?.geometry.type !== 'Point') return;
        const [longitude, latitude] = pin.geometry.coordinates;
        if (pin.properties.cluster) {
          const source = drawn.getSource<GeoJSONSource>(SOURCE);
          const zoom = await source?.getClusterExpansionZoom(pin.properties.cluster_id);
          if (zoom !== undefined) drawn.easeTo({ center: [longitude, latitude], zoom: zoom + 0.5 });
          return;
        }
        // In the middle of the map there's room for its card
        drawn.easeTo({ center: [longitude, latitude] });
        const popup = new maplibre.Popup({ offset: 20, maxWidth: 'min(18rem, 90cqw)' })
          .setLngLat([longitude, latitude])
          .setDOMContent(venueCard(venues[pin.properties.index]))
          .addTo(drawn);
        // The keyboard goes to the card, so Escape closes it, and however it's closed the keyboard
        // goes back to the map, unless it has somewhere else to be
        popup.getElement().addEventListener('keydown', ({ key }) => {
          if (key === 'Escape') popup.remove();
        });
        popup.on('close', () => {
          if (document.activeElement === document.body) canvas.focus({ preventScroll: true });
        });
      });
    }

    const watchPage = ref((_node, signal) => {
      const nextDark = isDark();
      if (dark !== nextDark) {
        dark = nextDark;
        previewFailed = false;
        handle.update();
      }
      const theme = new MutationObserver(() => {
        const updated = isDark();
        if (dark !== updated) {
          dark = updated;
          previewFailed = false;
          handle.update();
        }
      });
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      signal.addEventListener('abort', () => theme.disconnect(), { once: true });
    });

    function previewError() {
      // The server can fail to draw a preview even when the browser can load the tiles.
      previewFailed = true;
      if (!activated) activate();
      else handle.update();
    }

    const checkPreview = ref((node) => {
      const picture = node as HTMLImageElement;
      const expected = isDark()
        ? handle.props.preview.dark.desktop
        : handle.props.preview.light.desktop;
      if (
        picture.getAttribute('src') === expected &&
        picture.complete &&
        picture.naturalWidth === 0
      ) {
        previewError();
      }
    });

    const mount = ref((node, signal) => {
      // Another language's map takes the place of the one before
      if (state !== 'loading') become('loading');
      draw(node as HTMLElement, signal).catch((error: unknown) => {
        if (!signal.aborted) {
          console.error(error);
          become('failed');
        }
      });
    });

    return () => {
      const { areas, preview, words } = handle.props;
      const mapVisible = state === 'ready';
      const failed = state === 'failed';
      const current = dark ? preview.dark : preview.light;
      const hideBox = previewFailed && failed;

      return (
        <>
          {areas.length > 1 && !hideBox && (
            <div role="group" aria-label={words.areas} mix={bar}>
              {areas.map(({ label, bounds }) => (
                <button
                  type="button"
                  mix={[
                    areaButton,
                    on('click', () => {
                      activate(true, bounds);
                    }),
                  ]}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div
            hidden={hideBox}
            mix={[
              box,
              watchPage,
              on('pointermove', (event) => {
                if (event.pointerType !== 'touch') activate();
              }),
              on('pointerdown', (event) => {
                if (!event.isPrimary) activate();
              }),
              on('focusin', () => activate()),
              on('click', (event) => {
                if (event.target instanceof Element && event.target.closest('a')) return;
                activate(true);
              }),
            ]}
          >
            {!mapVisible && (
              <>
                {!previewFailed && (
                  <picture mix={previewPicture}>
                    <source media={showsMapMedia.mobile} srcset={current.mobile} />
                    <img
                      src={current.desktop}
                      width={960}
                      height={540}
                      alt={words.map}
                      fetchPriority="high"
                      decoding="sync"
                      mix={[previewImage, checkPreview, on('error', previewError)]}
                    />
                  </picture>
                )}
                <div mix={attribution}>
                  <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
                    {words.openMapTiles}
                  </a>
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {words.attribution}
                  </a>
                </div>
              </>
            )}
            {activated && !failed && (
              /* The map keeps the words it was made with, so another language has one of its own */
              <div
                key={words.map}
                inert={!mapVisible || undefined}
                style={mapVisible ? undefined : { opacity: 0, pointerEvents: 'none' }}
                mix={[frame, mount]}
              />
            )}
          </div>
          {hideBox && (
            <p role="status" mix={failure}>
              {words.failed}
            </p>
          )}
        </>
      );
    };
  }
);
