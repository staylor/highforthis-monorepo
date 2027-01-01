import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent, Popup } from 'maplibre-gl';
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

/**
 * A venue's pin, and what it opens. A venue has a page, and its shows. A place has neither, so its
 * card has all there is to say about it, and its pin counts as one.
 */
export interface MapVenue {
  id: string;
  name: string;
  href?: string;
  /** What a place serves, before its name on its card */
  emoji?: string;
  place: string;
  latitude: number;
  longitude: number;
  shows?: { date: string; name: string; href: string }[];
  about?: PlaceDetails;
}

interface PlaceDetails {
  description?: string;
  address?: { text: string; href: string };
  website?: string;
}

interface ShowsMapProps {
  library: MapLibrary;
  venues: MapVenue[];
  /** The parts of the country to go between, and where from. The map opens at the first. */
  areas: { label: string; views: Record<ShowsMapFrame, MapView> }[];
  /** Whether a pin has a number only when it's several, as the places' do */
  plain?: boolean;
  /** The language of place descriptions, on a page that's in another */
  descriptionLang?: string;
  /**
   * The CMS's pictures of the first area, which the page has until MapLibre has drawn it. There are
   * none of the places that are left by a filter, so MapLibre draws those at once.
   */
  preview?: Record<'light' | 'dark', Record<ShowsMapFrame, string>>;
  dark?: boolean;
  words: MapWords & {
    areas: string;
    failed: string;
    openInMaps?: string;
    website?: string;
  };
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

/** A link to another site, in a tab of its own */
function outsideLink(href: string, words: string) {
  const anchor = link(href, words);
  anchor.target = '_blank';
  anchor.rel = 'noreferrer';
  return anchor;
}

function paragraph(content: string | Node) {
  const words = document.createElement('p');
  words.append(content);
  return words;
}

/** What a place's card has under its name: what it's like, where it is, and its website */
function placeDetails(
  { description, address, website }: PlaceDetails,
  name: string,
  options: { descriptionLang?: string; openInMaps?: string; website?: string }
) {
  const details: Node[] = [];
  if (description) {
    const words = paragraph(description);
    if (options.descriptionLang) words.lang = options.descriptionLang;
    details.push(words);
  }
  if (address) {
    const anchor = outsideLink(address.href, address.text);
    if (options.openInMaps) anchor.title = options.openInMaps;
    details.push(paragraph(anchor));
  }
  if (website && options.website) {
    const anchor = outsideLink(website, `${options.website} →`);
    anchor.setAttribute('aria-label', `${options.website}: ${name}`);
    details.push(paragraph(anchor));
  }
  return details;
}

/** What a venue's pin opens: its name, where it is, and its shows or a place's details */
function venueCard(
  { name, href, emoji, place, shows, about }: MapVenue,
  options: { descriptionLang?: string; openInMaps?: string; website?: string }
) {
  const card = document.createElement('div');
  // MapLibre focuses the first tabbable element. A place has no link on its name, so focusing
  // its address or website would scroll past the start of a long description.
  if (!href) {
    card.tabIndex = 0;
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', name);
  }
  const title = paragraph(href ? link(href, name) : name);
  if (emoji) {
    const picture = document.createElement('span');
    picture.ariaHidden = 'true';
    picture.textContent = `${emoji} `;
    title.prepend(picture);
  }
  card.append(title, paragraph(place));
  if (about) card.append(...placeDetails(about, name, options));
  if (!shows) return card;
  const list = document.createElement('ul');
  for (const show of shows) {
    const item = document.createElement('li');
    const date = document.createElement('span');
    date.textContent = show.date;
    item.append(date, link(show.href, show.name));
    list.append(item);
  }
  card.append(list);
  return card;
}

/** Puts the venues on the map. A style brings its own layers, so it's done again after each. */
function addPins(map: MapLibreMap, data: ReturnType<typeof pinFeatures>, plain?: boolean) {
  map.addSource(SOURCE, {
    type: 'geojson',
    data,
    cluster: true,
    clusterRadius: pinClusters.radius,
    clusterMaxZoom: pinClusters.maxZoom,
    clusterProperties: {
      shows: ['+', ['get', 'shows']],
      // All the pins in a cluster belong to the same revision of the source.
      revision: ['max', ['get', 'revision']],
    },
  });
  for (const layer of pinLayers(SOURCE, isDark(), plain)) map.addLayer(layer);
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

// Without a picture there's nothing in the box until a script draws it
const scripted = css({ '@media (scripting: none)': { display: 'none' } });

const cards = css({
  // A card is measured against the map it's on
  containerType: 'size',
  // What a pin opens
  '& .maplibregl-popup-content': {
    borderRadius: '0.5rem',
    padding: '0 2rem 0 0',
    backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
    color: 'light-dark(var(--neutral-900), #fff)',
    fontFamily: 'inherit',
    ...text.sm,
  },
  // Scroll the card within the space above the pin. Its sibling close button stays in reach.
  '& .maplibregl-popup-content > div': {
    maxHeight: 'min(16rem, calc(50cqh - 2.75rem))',
    overflowY: 'auto',
    overflowWrap: 'anywhere',
    padding: '0.75rem 0 0.75rem 0.75rem',
  },
  '& .maplibregl-popup-content a': { color: 'var(--pink-text)' },
  '& .maplibregl-popup-content a:hover': { textDecoration: 'underline' },
  '& .maplibregl-popup-content p:first-child': { fontWeight: 700 },
  '& .maplibregl-popup-content p:nth-child(2)': { ...text.xs, color: 'var(--muted)' },
  // A place's details, whose lines are as they were written
  '& .maplibregl-popup-content p:nth-child(n + 3)': {
    marginTop: '0.5rem',
    whiteSpace: 'pre-line',
  },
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
 * The venues with shows coming up, each a pin with how many it has, or the places. It starts as a picture that
 * GraphQL drew, without any of MapLibre, which takes its place once the reader goes to use the map or
 * picks an area. MapLibre draws the same pins (shared/src/shows-map.ts) from the same place, so nothing
 * moves when it does.
 * The pins are drawn on a canvas, which a keyboard or screen reader can't get at, so the page has
 * the same venues under it, or the links to lists of them.
 */
export const ShowsMap = clientEntry(
  import.meta.url,
  function ShowsMap(handle: Handle<ShowsMapProps>) {
    let target: ShowsMapProps['areas'][number] | undefined;
    let popup: Popup | undefined;
    let shown = handle.props.venues;
    let revision = 0;
    const pins = () =>
      pinFeatures(
        shown.map((venue) => ({ ...venue, shows: venue.shows?.length ?? 1 })),
        revision
      );

    /** Puts what a filter leaves on a map that's already there. */
    function follow() {
      const { venues } = handle.props;
      // Only a new page's results should retry a failed map. A filter can leave the same pins.
      if (venues === shown) return;
      const changed = JSON.stringify(venues) !== JSON.stringify(shown);
      shown = venues;
      if (!changed && !map.missing()) return;
      revision++;
      target = undefined;
      handle.queueTask(() =>
        map.refresh((drawn) => {
          popup?.remove();
          drawn.getSource<GeoJSONSource>(SOURCE)?.setData(pins());
        })
      );
    }

    const map = previewedMap(handle, {
      preview: (dark) => handle.props.preview?.[dark ? 'dark' : 'light'].desktop,
      camera: () => (target ?? handle.props.areas[0]).views[currentFrame()],
      // The server can fail to draw a preview even when the browser can load the tiles
      drawnWithoutPreview: true,
      styles: cards,
      setUp(drawn, maplibre) {
        drawn.on('style.load', () => addPins(drawn, pins(), handle.props.plain));

        const canvas = drawn.getCanvas();
        drawn.on('mouseenter', PINS, () => (canvas.style.cursor = 'pointer'));
        drawn.on('mouseleave', PINS, () => (canvas.style.cursor = ''));
        drawn.on('click', PINS, async ({ features }: MapLayerMouseEvent) => {
          const [pin] = features ?? [];
          if (pin?.geometry.type !== 'Point') return;
          const [longitude, latitude] = pin.geometry.coordinates;
          if (pin.properties.cluster) {
            // Cluster IDs are local to a set of pins, which can change even during the zoom lookup.
            const before = pin.properties.revision;
            if (before !== revision) return;
            const source = drawn.getSource<GeoJSONSource>(SOURCE);
            const zoom = await source?.getClusterExpansionZoom(pin.properties.cluster_id);
            if (zoom !== undefined && before === revision)
              drawn.easeTo({ center: [longitude, latitude], zoom: zoom + 0.5 });
            return;
          }
          // MapLibre can still show the old pins while it applies setData. A filter can move
          // a venue in the list or leave it out entirely.
          const venue = shown.find(({ id }) => id === pin.properties.id);
          if (!venue) return;
          // In the middle of the map there's room for its card
          drawn.easeTo({ center: [longitude, latitude] });
          const { descriptionLang, words } = handle.props;
          const opened = new maplibre.Popup({ offset: 20, maxWidth: 'min(18rem, 90cqw)' })
            .setLngLat([longitude, latitude])
            .setDOMContent(
              venueCard(venue, {
                descriptionLang,
                openInMaps: words.openInMaps,
                website: words.website,
              })
            )
            .addTo(drawn);
          popup = opened;
          // The keyboard goes to the card, so Escape closes it, and however it's closed the keyboard
          // goes back to the map, unless it has somewhere else to be
          opened.getElement().addEventListener('keydown', ({ key }) => {
            if (key === 'Escape') opened.remove();
          });
          opened.on('close', () => {
            if (popup === opened) popup = undefined;
            if (document.activeElement === document.body) canvas.focus({ preventScroll: true });
          });
        });
      },
    });

    return () => {
      const { areas, preview, words } = handle.props;
      follow();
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
          {map.render(preview ? box : [box, scripted], words.map, (dark, mix) => {
            if (!preview) return null;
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
