import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl';
import { clientEntry, css, on, type Handle } from 'remix/component';

import {
  pinClusters,
  pinFeatures,
  pinLayers,
  PINS,
  SHOWS_MAP_FRAMES,
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
} from '@highforthis/shared/shows-map';

import { isDark, mapBox, previewedMap, type MapLibrary, type MapWords } from './map.tsx';
import { merge, quietButton, text, type Styles } from './styles.ts';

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
  library: MapLibrary;
  venues: MapVenue[];
  /** The parts of the country to go between, and where from. The map opens at the first. */
  areas: { label: string; views: Record<ShowsMapFrame, MapView> }[];
  /** The server's pictures of the first area, which the page has until MapLibre has drawn it */
  preview: Record<'light' | 'dark', Record<ShowsMapFrame, string>>;
  dark?: boolean;
  words: MapWords & { areas: string; failed: string };
}

const SOURCE = 'venues';

/** The frame the page has the map in at its width now */
const currentFrame = () =>
  SHOWS_MAP_FRAMES.find((frame) => matchMedia(showsMapFrames[frame].media).matches) ?? 'desktop';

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

/** Puts the venues on the map. A style brings its own layers, so it's done again after each. */
function addPins(map: MapLibreMap, venues: MapVenue[], dark: boolean) {
  map.addSource(SOURCE, {
    type: 'geojson',
    data: pinFeatures(venues.map((venue) => ({ ...venue, shows: venue.shows.length }))),
    cluster: true,
    clusterRadius: pinClusters.radius,
    clusterMaxZoom: pinClusters.maxZoom,
    clusterProperties: { shows: ['+', ['get', 'shows']] },
  });
  for (const layer of pinLayers(SOURCE, dark)) map.addLayer(layer);
}

const bar = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '0.5rem',
  marginBottom: '1rem',
  // There's no map to move without a script
  '@media (scripting: none)': { display: 'none' },
});
const areaButton = css(quietButton);

/** Styles for each of the map's frames, at the widths of the page that have it */
const inEachFrame = (styles: (frame: { width: number; height: number }) => Styles) =>
  Object.fromEntries(
    Object.values(showsMapFrames).map((frame) => [`@media ${frame.media}`, styles(frame)])
  ) as Styles;

const box = css(
  merge(
    mapBox,
    // As wide as its picture at most, with the border
    inEachFrame(({ width, height }) => ({ height: `${height}px`, maxWidth: `${width + 2}px` }))
  )
);

const cards = css({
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
});

// The middle of the picture is the middle of the frame, which cuts off what there's no room for
const previewPicture = css({
  position: 'absolute',
  inset: 0,
  display: 'grid',
  gridTemplate: '100% / 100%',
  placeItems: 'center',
});

const previewImage = css({
  // The picture's sources are in the grid too, and would otherwise have this cell
  gridArea: '1 / 1',
  maxWidth: 'none',
  ...inEachFrame(({ width, height }) => ({ width: `${width}px`, height: `${height}px` })),
  // It keeps its size too when the page goes to another frame, until that one's picture is there
  objectFit: 'none',
});

const failure = css({ ...text.sm, color: 'var(--muted)' });

/**
 * The venues with shows coming up, each a pin with how many it has. It starts as a picture the
 * server drew, without any of MapLibre, which takes its place once the reader goes to use the map or
 * picks an area. MapLibre draws the same pins (shared/src/shows-map.ts) from the same place, so nothing
 * moves when it does.
 * The pins are drawn on a canvas, which a keyboard or screen reader can't get at, so the page lists
 * the same venues under it.
 */
export const ShowsMap = clientEntry(
  import.meta.url,
  function ShowsMap(handle: Handle<ShowsMapProps>) {
    let target: ShowsMapProps['areas'][number] | undefined;

    const map = previewedMap(handle, {
      preview: (dark) => handle.props.preview[dark ? 'dark' : 'light'].desktop,
      camera: () => (target ?? handle.props.areas[0]).views[currentFrame()],
      // The server can fail to draw a preview even when the browser can load the tiles
      drawnWithoutPreview: true,
      styles: cards,
      setUp(drawn, maplibre) {
        const { venues } = handle.props;
        drawn.on('style.load', () => addPins(drawn, venues, isDark()));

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
            if (zoom !== undefined)
              drawn.easeTo({ center: [longitude, latitude], zoom: zoom + 0.5 });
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
      },
    });

    return () => {
      const { areas, preview, words } = handle.props;
      return (
        <>
          {areas.length > 1 && !map.missing() && (
            <div role="group" aria-label={words.areas} mix={bar}>
              {areas.map((area) => (
                <button
                  type="button"
                  mix={[
                    areaButton,
                    on('click', () => {
                      target = area;
                      map.go();
                    }),
                  ]}
                >
                  {area.label}
                </button>
              ))}
            </div>
          )}
          {map.render(box, words.map, (dark, mix) => {
            const pictures = dark ? preview.dark : preview.light;
            return (
              <picture mix={previewPicture}>
                {SHOWS_MAP_FRAMES.map((frame) => (
                  <source
                    key={frame}
                    media={showsMapFrames[frame].media}
                    srcset={`${pictures[frame]} 2x`}
                  />
                ))}
                <img
                  src={pictures.desktop}
                  alt={words.map}
                  fetchPriority="high"
                  decoding="sync"
                  mix={[previewImage, mix]}
                />
              </picture>
            );
          })}
          {map.missing() && (
            <p role="status" mix={failure}>
              {words.failed}
            </p>
          )}
        </>
      );
    };
  }
);
