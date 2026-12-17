import type * as MapLibreModule from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import { merge, quietButton, text } from './styles.ts';

type MapLibre = typeof MapLibreModule;

/** A venue's pin, and what it opens */
export interface MapVenue {
  name: string;
  href: string;
  place: string;
  latitude: number;
  longitude: number;
  shows: { date: string; name: string; href: string }[];
}

interface ShowsMapProps {
  library: { script: string; stylesheet: string };
  venues: MapVenue[];
  /** The parts of the country to go between. The map opens at the first. */
  areas: { label: string; bounds: [number, number, number, number] }[];
  words: {
    map: string;
    areas: string;
    failed: string;
    zoomIn: string;
    zoomOut: string;
    close: string;
    credits: string;
    scroll: string;
    scrollOnMac: string;
    twoFingers: string;
  };
}

// OpenFreeMap's, which need no key
const STYLES = 'https://tiles.openfreemap.org/styles';
const isDark = () => document.documentElement.classList.contains('dark');
const styleFor = (dark: boolean) => `${STYLES}/${dark ? 'dark' : 'positron'}`;

const PINK = '#c20070';
const SOURCE = 'venues';
const PINS = 'venue-pins';
const FIT = { padding: 56, maxZoom: 13 };

/**
 * MapLibre's own styles, once, in the layer the site's plain stylesheets are in, so that css()
 * wins over them.
 */
function loadStyles(href: string) {
  const id = 'map-styles';
  if (document.getElementById(id)) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `@import url("${href}") layer(base);`;
    style.onload = () => resolve();
    style.onerror = () => {
      style.remove();
      reject(new Error(`Could not load ${href}`));
    };
    document.head.append(style);
  });
}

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

const frame = css({
  position: 'relative',
  overflow: 'hidden',
  height: 'clamp(20rem, 60vh, 36rem)',
  // A card is measured against the map it's on
  containerType: 'size',
  fontFamily: 'inherit',
  border: '1px solid var(--card-border)',
  borderRadius: '0.75rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
  '@media (scripting: none)': { display: 'none' },
  '&[hidden]': { display: 'none' },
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
  // The zoom buttons and the credits, whose icons are black pictures
  '& .maplibregl-ctrl-group, & .maplibregl-ctrl-attrib.maplibregl-compact': {
    backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
    color: 'light-dark(var(--neutral-900), #fff)',
  },
  '& .maplibregl-ctrl-attrib a': { color: 'inherit' },
  '& .maplibregl-ctrl-group button + button': { borderTopColor: 'var(--card-border)' },
  '.dark & .maplibregl-ctrl-icon, .dark & .maplibregl-ctrl-attrib-button': { filter: 'invert(1)' },
});
const failure = css({ ...text.sm, color: 'var(--muted)' });

/**
 * The venues with shows coming up, each a pin with how many it has. The pins are drawn on a canvas,
 * which a keyboard or a screen reader can't get at, so the page lists the same venues under it.
 * That's also what's there without a script, or when the map can't load.
 */
export const ShowsMap = clientEntry(
  import.meta.url,
  function ShowsMap(handle: Handle<ShowsMapProps>) {
    let map: MapLibreMap | undefined;
    let state: 'loading' | 'ready' | 'failed' = 'loading';

    function become(next: typeof state) {
      state = next;
      handle.update();
    }

    async function draw(container: HTMLElement, signal: AbortSignal) {
      const { library, venues, areas, words } = handle.props;
      const [maplibre] = await Promise.all([
        import(library.script) as Promise<MapLibre>,
        loadStyles(library.stylesheet),
      ]);
      if (signal.aborted) return;

      let dark = isDark();
      const drawn = new maplibre.Map({
        container,
        style: styleFor(dark),
        bounds: areas[0].bounds,
        fitBoundsOptions: FIT,
        // The page still scrolls with the pointer over the map, or with one finger on it
        cooperativeGestures: true,
        dragRotate: false,
        touchPitch: false,
        locale: {
          'Map.Title': words.map,
          'NavigationControl.ZoomIn': words.zoomIn,
          'NavigationControl.ZoomOut': words.zoomOut,
          'Popup.Close': words.close,
          'AttributionControl.ToggleAttribution': words.credits,
          'CooperativeGesturesHandler.WindowsHelpText': words.scroll,
          'CooperativeGesturesHandler.MacHelpText': words.scrollOnMac,
          'CooperativeGesturesHandler.MobileHelpText': words.twoFingers,
        },
      });
      map = drawn;
      drawn.touchZoomRotate.disableRotation();
      drawn.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');

      // The site's switch changes the map with the page
      const theme = new MutationObserver(() => {
        if (dark !== isDark()) {
          dark = isDark();
          drawn.setStyle(styleFor(dark));
        }
      });
      theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      signal.addEventListener('abort', () => {
        theme.disconnect();
        drawn.remove();
        if (map === drawn) map = undefined;
      });

      drawn.on('style.load', () => {
        addPins(drawn, venues, dark);
        if (state === 'loading') become('ready');
      });
      // A tile that doesn't come leaves a gap. Without the style there's nothing to see at all.
      drawn.on('error', ({ error }) => {
        if (state === 'loading') {
          console.error(error);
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
      const { areas, words } = handle.props;
      return (
        <>
          {areas.length > 1 && state !== 'failed' && (
            <div role="group" aria-label={words.areas} mix={bar}>
              {areas.map(({ label, bounds }) => (
                <button
                  type="button"
                  disabled={state !== 'ready'}
                  mix={[
                    areaButton,
                    on('click', () => {
                      map?.fitBounds(bounds, FIT);
                    }),
                  ]}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {/* The map keeps the words it was made with, so another language has one of its own */}
          <div key={words.map} hidden={state === 'failed'} mix={[frame, mount]} />
          {state === 'failed' && (
            <p role="status" mix={failure}>
              {words.failed}
            </p>
          )}
        </>
      );
    };
  }
);
