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
  /** Server-rendered OpenFreeMap previews shown until MapLibre draws its first frame. */
  preview: { light: string; dark: string };
  /**
   * Whether the reader's last page was in the dark, as the dark mode switch's cookie tells the
   * server. The page starts with that preview, so a reader in the dark isn't sent the light one.
   */
  dark?: boolean;
  /** Without a venue picture above it, the map opens the page. */
  priority?: boolean;
  /** Link to open the venue in Apple Maps. */
  mapsUrl: string;
  words: MapWords & {
    attribution: string;
    openInMaps: string;
  };
}

const SOURCE = 'venue';
const INTERACTION_EVENTS = [
  'pointermove',
  'pointerdown',
  'touchstart',
  'wheel',
  'scroll',
  'keydown',
] as const;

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
  overflow: 'hidden',
  width: '100%',
  aspectRatio: '1',
  border: '1px solid var(--card-border)',
  borderRadius: '0.75rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
  boxShadow: 'var(--shadow-lg)',
  contain: 'layout style paint',
  '&[hidden]': { display: 'none' },
});

const previewImage = css({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const attribution = css({
  position: 'absolute',
  right: 0,
  bottom: 0,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: '1.5rem',
  padding: '0 0.5rem',
  borderTopLeftRadius: '0.375rem',
  backgroundColor: 'light-dark(rgb(255 255 255 / 0.92), rgb(23 23 23 / 0.92))',
  color: 'light-dark(var(--neutral-900), #fff)',
  ...text.xs,
  '&:hover': { textDecoration: 'underline' },
});

const frame = css(
  merge(mapFrame, {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    border: 'none',
    borderRadius: 0,
  })
);

const openLink = css({
  ...textLink,
  ...text.sm,
  fontWeight: 500,
  alignSelf: 'flex-start',
  paddingBlock: '0.25rem',
});

/**
 * A venue's location: renders a crisp server-drawn OpenFreeMap preview immediately (with zero JS
 * on initial load), then seamlessly upgrades in place to an interactive MapLibre map once the
 * reader is active on the page. Always includes an "Open in Maps" link under the map.
 */
export const VenueMap = clientEntry(
  import.meta.url,
  function VenueMap(handle: Handle<VenueMapProps>) {
    let place = `${handle.props.latitude},${handle.props.longitude}`;
    // Where the server took the page to start. The page itself is followed from then on.
    let dark = handle.props.dark ?? false;
    let activated = false;
    let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
    let previewFailed = false;

    function become(next: typeof state) {
      state = next;
      handle.update();
    }

    function activate() {
      if (activated) return;
      activated = true;
      state = 'loading';
      handle.update();
    }

    async function draw(container: HTMLElement, signal: AbortSignal) {
      const { library, latitude, longitude, words } = handle.props;
      const maplibre = await loadMapLibre(library);
      if (signal.aborted) return;

      const currentDark = isDark();
      const drawn = new maplibre.Map({
        container,
        style: styleFor(currentDark),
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
      followTheme(drawn, signal, currentDark);

      drawn.on('style.load', () => {
        addPin(drawn, longitude, latitude, isDark());
      });
      // Reveal MapLibre once its first frame is painted so the static preview swaps seamlessly
      const reveal = () => {
        if (!signal.aborted && state === 'loading') become('ready');
      };
      drawn.on('load', reveal);
      drawn.on('idle', reveal);
      // A tile that doesn't come leaves a gap. Without the style, stay on the static preview.
      drawn.on('error', ({ error }) => {
        if (!signal.aborted && state === 'loading') {
          console.error(error);
          become('failed');
        }
      });
    }

    const watchPage = ref((_node, signal) => {
      const nextDark = isDark();
      if (dark !== nextDark) {
        dark = nextDark;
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

      // Load MapLibre right away after in-site navigation; on a cold page load, wait until the
      // reader moves, scrolls, touches, or presses a key so initial load stays off the main thread.
      if (navigator.userActivation?.hasBeenActive) {
        activate();
        return;
      }
      const wake = new AbortController();
      const trigger = () => {
        wake.abort();
        activate();
      };
      signal.addEventListener('abort', () => wake.abort(), { once: true });
      for (const type of INTERACTION_EVENTS) {
        window.addEventListener(type, trigger, { once: true, passive: true, signal: wake.signal });
      }
    });

    const mount = ref((node, signal) => {
      // Another venue's or another language's map takes the place of the one before
      if (state !== 'loading') become('loading');
      draw(node as HTMLElement, signal).catch((error: unknown) => {
        if (!signal.aborted) {
          console.error(error);
          become('failed');
        }
      });
    });

    return () => {
      const { latitude, longitude, preview, priority, mapsUrl, words } = handle.props;
      const current = `${latitude},${longitude}`;
      if (current !== place) {
        place = current;
        previewFailed = false;
        state = activated ? 'loading' : 'idle';
      }

      const mapVisible = state === 'ready';
      const hideBox = previewFailed && (!activated || state === 'failed');

      return (
        <div mix={wrapper}>
          <div hidden={hideBox} mix={[box, watchPage, on('click', activate)]}>
            {!mapVisible && (
              <>
                {!previewFailed && (
                  <img
                    src={dark ? preview.dark : preview.light}
                    width={300}
                    height={300}
                    alt={words.map}
                    fetchPriority={priority ? 'high' : undefined}
                    loading={priority ? undefined : 'lazy'}
                    decoding={priority ? 'sync' : 'async'}
                    mix={[
                      previewImage,
                      on('error', () => {
                        previewFailed = true;
                        handle.update();
                      }),
                    ]}
                  />
                )}
                <a
                  href="https://www.openstreetmap.org/copyright"
                  target="_blank"
                  rel="noreferrer"
                  mix={attribution}
                >
                  {words.attribution}
                </a>
              </>
            )}
            {activated && state !== 'failed' && (
              /* The map keeps its coordinates and language, so switching either draws a fresh one */
              <div
                key={`${current},${words.map}`}
                inert={!mapVisible || undefined}
                style={mapVisible ? undefined : { opacity: 0, pointerEvents: 'none' }}
                mix={[frame, mount]}
              />
            )}
          </div>
          <a href={mapsUrl} mix={openLink}>
            {words.openInMaps} →
          </a>
        </div>
      );
    };
  }
);
