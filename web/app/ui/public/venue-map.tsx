import type { Map as MapLibreMap } from 'maplibre-gl';
import { clientEntry, css, type Handle } from 'remix/component';

import { PINK } from '@highforthis/shared/map-style';

import { isDark, mapBox, previewedMap, type MapLibrary, type MapWords } from './map.tsx';
import { merge, text, textLink } from './styles.ts';

interface VenueMapProps {
  library: MapLibrary;
  latitude: number;
  longitude: number;
  /**
   * The CMS's pictures of the map, shown until MapLibre draws its first frame. A venue without them
   * has no map yet, just the link.
   */
  preview?: { light: string; dark: string };
  dark?: boolean;
  /** Without a venue picture above it, the map opens the page. */
  priority?: boolean;
  /** Link to open the venue in Apple Maps, or in Google Maps on Android. */
  mapsUrl: string;
  words: MapWords & { openInMaps: string };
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

const box = css(merge(mapBox, { aspectRatio: '1', boxShadow: 'var(--shadow-lg)' }));

const previewImage = css({
  display: 'block',
  width: '100%',
  height: '100%',
  objectFit: 'cover',
});

const openLink = css({
  ...textLink,
  ...text.sm,
  fontWeight: 500,
  alignSelf: 'flex-start',
  paddingBlock: '0.25rem',
});

/**
 * A venue's location: a crisp OpenFreeMap picture GraphQL drew, which MapLibre takes the place of
 * once the reader goes to use it. Always includes an "Open in Maps" link under the map.
 */
export const VenueMap = clientEntry(
  import.meta.url,
  function VenueMap(handle: Handle<VenueMapProps>) {
    const map = previewedMap(handle, {
      preview: (dark) => handle.props.preview?.[dark ? 'dark' : 'light'] ?? '',
      camera: () => ({ center: [handle.props.longitude, handle.props.latitude], zoom: 15 }),
      setUp(drawn) {
        const { latitude, longitude } = handle.props;
        drawn.on('style.load', () => addPin(drawn, longitude, latitude, isDark()));
      },
    });

    return () => {
      const { latitude, longitude, preview, priority, mapsUrl, words } = handle.props;
      return (
        <div mix={wrapper}>
          {preview &&
            map.render(box, `${latitude},${longitude},${words.map}`, (dark, mix) => (
              <img
                src={dark ? preview.dark : preview.light}
                width={300}
                height={300}
                alt={words.map}
                fetchPriority={priority ? 'high' : undefined}
                loading={priority ? undefined : 'lazy'}
                decoding={priority ? 'sync' : 'async'}
                mix={[previewImage, mix]}
              />
            ))}
          <a href={mapsUrl} mix={openLink}>
            {words.openInMaps} →
          </a>
        </div>
      );
    };
  }
);
