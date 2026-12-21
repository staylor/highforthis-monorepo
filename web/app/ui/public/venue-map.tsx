import type { Map as MapLibreMap } from 'maplibre-gl';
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
import { merge, text, textLink } from './styles.ts';

interface VenueMapProps {
  library: MapLibrary;
  latitude: number;
  longitude: number;
  /** Link to open the venue in Apple Maps. */
  mapsUrl: string;
  words: MapWords & {
    viewMap: string;
    loading: string;
    failed: string;
    openInMaps: string;
  };
}

const SOURCE = 'venue';

/** Puts the venue's pin on the map. A style brings its own layers, so it's done again after each. */
function addPin(map: MapLibreMap, longitude: number, latitude: number, dark: boolean) {
  map.addSource(SOURCE, {
    type: 'geojson',
    data: {
      type: 'Feature',
      properties: {},
      geometry: { type: 'Point', coordinates: [longitude, latitude] },
    },
  });
  map.addLayer({
    id: 'venue-pin-halo',
    type: 'circle',
    source: SOURCE,
    paint: {
      'circle-color': PINK,
      'circle-opacity': dark ? 0.3 : 0.2,
      'circle-radius': 18,
    },
  });
  map.addLayer({
    id: 'venue-pin',
    type: 'circle',
    source: SOURCE,
    paint: {
      'circle-color': PINK,
      'circle-radius': 9,
      'circle-stroke-color': dark ? '#0a0a0a' : '#fff',
      'circle-stroke-width': 2.5,
    },
  });
}

const wrapper = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '0.5rem',
  flexShrink: 0,
  width: 300,
  maxWidth: '100%',
});

const box = css({
  position: 'relative',
  width: '100%',
  aspectRatio: '1',
  '@media (scripting: none)': { display: 'none' },
  '&[hidden]': { display: 'none' },
});

const frame = css(
  merge(mapFrame, {
    width: '100%',
    height: '100%',
    contain: 'layout style paint',
    boxShadow: 'var(--shadow-lg)',
  })
);

const preview = css({
  position: 'relative',
  display: 'grid',
  placeItems: 'center',
  width: '100%',
  height: '100%',
  overflow: 'hidden',
  cursor: 'pointer',
  border: '1px solid var(--card-border)',
  borderRadius: '0.75rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
  boxShadow: 'var(--shadow-lg)',
  color: 'light-dark(var(--neutral-900), #fff)',
  transition: 'border-color 150ms var(--ease), box-shadow 150ms var(--ease)',
  '&:hover': {
    borderColor: 'rgb(229 0 130 / 0.45)',
  },
  '& svg': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  },
});

const badge = css({
  position: 'absolute',
  bottom: '0.875rem',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: '2rem',
  padding: '0.375rem 0.875rem',
  borderRadius: '9999px',
  border: '1px solid var(--card-border)',
  backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
  color: 'light-dark(var(--neutral-900), #fff)',
  boxShadow: 'var(--shadow-sm)',
  ...text.sm,
  fontWeight: 500,
});

const loadingBadge = css({
  position: 'absolute',
  inset: 0,
  display: 'grid',
  placeItems: 'center',
  pointerEvents: 'none',
  '& span': {
    padding: '0.375rem 0.875rem',
    borderRadius: '9999px',
    border: '1px solid var(--card-border)',
    backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
    color: 'var(--muted)',
    ...text.sm,
    fontWeight: 500,
  },
});

const failure = css({ ...text.sm, color: 'var(--muted)' });

const openLink = css({
  ...textLink,
  ...text.sm,
  fontWeight: 500,
  alignSelf: 'flex-start',
  paddingBlock: '0.25rem',
});

/** Stylized street grid and pink pin shown until the reader asks to load MapLibre. */
function MapPreviewArt() {
  return () => (
    <svg viewBox="0 0 300 300" aria-hidden="true">
      <g
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.1"
        strokeWidth="1.25"
        strokeLinecap="round"
      >
        <path d="M-20 70 L320 40" />
        <path d="M-20 135 L320 105" />
        <path d="M-20 205 L320 175" />
        <path d="M-20 265 L320 235" />
        <path d="M55 -20 L85 320" />
        <path d="M130 -20 L160 320" />
        <path d="M210 -20 L240 320" />
        <path d="M-10 20 L310 290" strokeOpacity="0.16" strokeWidth="2.5" />
      </g>
      <circle cx="150" cy="150" r="18" fill={PINK} fillOpacity="0.22" />
      <circle
        cx="150"
        cy="150"
        r="9"
        fill={PINK}
        stroke="light-dark(#ffffff, #0a0a0a)"
        strokeWidth="2.5"
      />
    </svg>
  );
}

/**
 * A venue's location: a lightweight preview card that loads an interactive MapLibre map on click,
 * with an "Open in Maps" link under it. Keeping MapLibre off the initial load avoids blocking the
 * main thread on mobile. Without a script, the card hides and the link remains.
 */
export const VenueMap = clientEntry(
  import.meta.url,
  function VenueMap(handle: Handle<VenueMapProps>) {
    let place = `${handle.props.latitude},${handle.props.longitude}`;
    let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';

    function become(next: typeof state) {
      state = next;
      handle.update();
    }

    async function draw(container: HTMLElement, signal: AbortSignal) {
      const { library, latitude, longitude, words } = handle.props;
      const maplibre = await loadMapLibre(library);
      if (signal.aborted) return;

      const dark = isDark();
      const drawn = new maplibre.Map({
        container,
        style: styleFor(dark),
        center: [longitude, latitude],
        zoom: 15,
        // The page still scrolls with the pointer over the map, or with one finger on it
        cooperativeGestures: true,
        dragRotate: false,
        touchPitch: false,
        locale: mapLocale(words),
      });
      drawn.touchZoomRotate.disableRotation();
      drawn.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');

      // The site's switch changes the map with the page
      followTheme(drawn, signal, dark);

      drawn.on('style.load', () => {
        addPin(drawn, longitude, latitude, isDark());
        if (state === 'loading') {
          become('ready');
          if (document.activeElement === document.body) {
            drawn.getCanvas().focus({ preventScroll: true });
          }
        }
      });
      // A tile that doesn't come leaves a gap. Without the style there's nothing to see at all.
      drawn.on('error', ({ error }) => {
        if (state === 'loading') {
          console.error(error);
          become('failed');
        }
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
      const { latitude, longitude, mapsUrl, words } = handle.props;
      const current = `${latitude},${longitude}`;
      if (current !== place) {
        place = current;
        state = 'idle';
      }

      return (
        <div mix={wrapper}>
          <div hidden={state === 'failed'} mix={box}>
            {state === 'idle' ? (
              <button
                type="button"
                mix={[
                  preview,
                  on('click', () => {
                    become('loading');
                  }),
                ]}
              >
                <MapPreviewArt />
                <span mix={badge}>{words.viewMap}</span>
              </button>
            ) : (
              <>
                {/* The map keeps the words it was made with, so another language has one of its own */}
                <div key={`${current},${words.map}`} mix={[frame, mount]} />
                {state === 'loading' && (
                  <div mix={loadingBadge} aria-hidden="true">
                    <span>{words.loading}</span>
                  </div>
                )}
              </>
            )}
          </div>
          {state === 'failed' && (
            <p role="status" mix={failure}>
              {words.failed}
            </p>
          )}
          <a href={mapsUrl} mix={openLink}>
            {words.openInMaps} →
          </a>
        </div>
      );
    };
  }
);
