import type * as MapLibreModule from 'maplibre-gl';
import type { CameraOptions, Map as MapLibreMap } from 'maplibre-gl';
import { css, on, ref, type Handle, type MixInput, type RemixNode } from 'remix/component';

import { styleFor } from '@highforthis/shared/map-style';

import { text, type Styles } from './styles.ts';

type MapLibre = typeof MapLibreModule;

export interface MapLibrary {
  script: string;
  stylesheet: string;
}

export interface MapWords {
  map: string;
  zoomIn: string;
  zoomOut: string;
  credits: string;
  scroll: string;
  scrollOnMac: string;
  twoFingers: string;
  close: string;
  attribution: string;
  openMapTiles: string;
}

interface PreviewedMapProps {
  library: MapLibrary;
  /**
   * Whether the reader's last page was in the dark, as the dark mode switch's cookie tells the
   * server. The page starts with that preview, so a reader in the dark isn't sent the light one.
   */
  dark?: boolean;
  words: MapWords;
}

export const isDark = () => document.documentElement.classList.contains('dark');

function mapLocale(words: MapWords) {
  return {
    'Map.Title': words.map,
    'NavigationControl.ZoomIn': words.zoomIn,
    'NavigationControl.ZoomOut': words.zoomOut,
    'Popup.Close': words.close,
    'AttributionControl.ToggleAttribution': words.credits,
    'CooperativeGesturesHandler.WindowsHelpText': words.scroll,
    'CooperativeGesturesHandler.MacHelpText': words.scrollOnMac,
    'CooperativeGesturesHandler.MobileHelpText': words.twoFingers,
  };
}

let stylesPromise: Promise<void> | undefined;

/**
 * MapLibre's own styles, once, in the layer the site's plain stylesheets are in, so that css()
 * wins over them. The document adopts them: client navigation takes out an element that a script
 * put in the head, and a map that's kept across it would lose its zoom buttons.
 */
function loadStyles(href: string) {
  stylesPromise ??= adoptStyles(href).catch((error: unknown) => {
    // The next map tries again
    stylesPromise = undefined;
    throw error;
  });
  return stylesPromise;
}

async function adoptStyles(href: string) {
  const response = await fetch(href);
  if (!response.ok) throw new Error(`Could not load ${href}`);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`@layer base {${await response.text()}}`);
  document.adoptedStyleSheets.push(sheet);
}

/** Loads MapLibre and its stylesheet together. */
export async function loadMapLibre(library: MapLibrary) {
  const [maplibre] = await Promise.all([
    import(library.script) as Promise<MapLibre>,
    loadStyles(library.stylesheet),
  ]);
  return maplibre;
}

/** What the preview and the map are in. The border and corners are the box's, not theirs. */
export const mapBox = {
  position: 'relative',
  overflow: 'hidden',
  width: '100%',
  border: '1px solid var(--card-border)',
  borderRadius: '0.75rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
  contain: 'layout style paint',
  '&[hidden]': { display: 'none' },
} satisfies Styles;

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

const frame = css({
  position: 'absolute',
  inset: 0,
  fontFamily: 'inherit',
  // The zoom buttons and the credits, whose icons are black pictures
  '& .maplibregl-ctrl-group, & .maplibregl-ctrl-attrib.maplibregl-compact': {
    backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
    color: 'light-dark(var(--neutral-900), #fff)',
  },
  '& .maplibregl-ctrl-attrib a': { color: 'inherit' },
  '& .maplibregl-ctrl-group button + button': { borderTopColor: 'var(--card-border)' },
  '.dark & .maplibregl-ctrl-icon, .dark & .maplibregl-ctrl-attrib-button': {
    filter: 'invert(1)',
  },
});

/**
 * A map that starts as a picture GraphQL drew, without any of MapLibre, which takes its place
 * once the reader goes to use the map.
 */
export function previewedMap(
  handle: Handle<PreviewedMapProps>,
  options: {
    /** The address of the picture for a theme. Without one, the map is drawn at once. */
    preview: (dark: boolean) => string | undefined;
    /** Where the map opens */
    camera: () => CameraOptions;
    /** Puts on a new map what's its own. A style brings its layers, so they go on after each. */
    setUp: (map: MapLibreMap, maplibre: MapLibre) => void;
    /** Whether MapLibre is loaded at once when there's no picture */
    drawnWithoutPreview?: boolean;
    /** Styles for what `setUp` puts on the map, which the page only has once there's a map */
    styles?: MixInput;
  }
) {
  let map: MapLibreMap | undefined;
  // Where the server took the page to start. The page itself is followed from then on.
  let dark = handle.props.dark ?? false;
  let state: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  /** The last picture that couldn't be had. Another theme's or venue's may still be. */
  let failedPreview: string | null = null;
  /** The key of the map in the page */
  let current: string | undefined;
  let mounted = false;
  let resting: number | undefined;

  const hasPreview = () => options.preview(dark) !== undefined;
  const previewFailed = () => hasPreview() && failedPreview === options.preview(dark);
  /** Whether there's neither a picture nor a map */
  const missing = () =>
    (previewFailed() && state === 'idle') ||
    ((previewFailed() || !hasPreview()) && state === 'failed');

  function become(next: typeof state) {
    state = next;
    handle.update();
  }

  function onLink(event: Event) {
    return event.target instanceof Element && event.target.closest('a');
  }

  /** Draws the interactive map. A map that failed is only drawn again when it's asked for. */
  function activate(again = false) {
    clearTimeout(resting);
    if (state === 'idle' || (again && state === 'failed')) become('loading');
  }

  async function draw(container: HTMLElement, signal: AbortSignal) {
    const { library, words } = handle.props;
    const maplibre = await loadMapLibre(library);
    if (signal.aborted) return;

    const drawn = new maplibre.Map({
      container,
      style: styleFor(isDark()),
      ...options.camera(),
      // The page still scrolls with the pointer over the map, or with one finger on it
      cooperativeGestures: true,
      dragRotate: false,
      touchPitch: false,
      locale: mapLocale(words),
    });
    map = drawn;
    signal.addEventListener('abort', () => {
      drawn.remove();
      if (map === drawn) map = undefined;
    });
    drawn.touchZoomRotate.disableRotation();
    drawn.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');

    let styled = false;
    drawn.on('style.load', () => (styled = true));
    // Once it's still, with its words faded in: they'd blink if it took the picture's place before
    drawn.on('idle', async () => {
      if (signal.aborted || state !== 'loading') return;
      // The credits go with the preview. A keyboard on either link is put on the map.
      const focused = container.parentElement?.contains(document.activeElement);
      state = 'ready';
      await handle.update();
      if (focused && !signal.aborted) drawn.getCanvas().focus({ preventScroll: true });
    });
    // MapLibre can finish loading even when the source's TileJSON failed, with just the pins to
    // see. Errors for individual tiles carry a tile and only leave a gap.
    drawn.on('error', (event) => {
      const sourceFailed = 'sourceId' in event && !('tile' in event);
      if (!signal.aborted && state === 'loading' && (!styled || sourceFailed)) {
        console.error(event.error);
        become('failed');
      }
    });
    options.setUp(drawn, maplibre);
  }

  const watchPage = ref((_node, signal) => {
    mounted = true;
    const follow = () => {
      if (dark === isDark()) return;
      dark = isDark();
      failedPreview = null;
      map?.setStyle(styleFor(dark));
      handle.update();
    };
    follow();
    if (!hasPreview()) activate();
    const theme = new MutationObserver(follow);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    signal.addEventListener('abort', () => {
      mounted = false;
      theme.disconnect();
      clearTimeout(resting);
    });
  });

  function previewError() {
    failedPreview = options.preview(dark) ?? null;
    if (options.drawnWithoutPreview) activate();
    handle.update();
  }

  // The picture can fail before the page's scripts are here to hear of it
  const checkPreview = ref((node) => {
    const picture = node as HTMLImageElement;
    // If the page's theme disagrees with the server's guess, watchPage swaps the preview instead
    const expected = picture.getAttribute('src') === options.preview(isDark());
    if (expected && picture.complete && picture.naturalWidth === 0) previewError();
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

  return {
    /** Goes to where `camera` says now, and draws the map if it isn't yet. */
    go() {
      // The preview is over a map that's still loading, so there's no journey to show
      if (state === 'ready') map?.flyTo(options.camera());
      else map?.jumpTo(options.camera());
      activate(true);
    },
    /** Has a map that's there show what the page has on it now, from where `camera` says. */
    refresh(show: (map: MapLibreMap) => void) {
      if (map) {
        show(map);
        if (state === 'ready') map.flyTo(options.camera());
        else map.jumpTo(options.camera());
      } else if (!hasPreview() || previewFailed()) {
        activate(true);
      }
    },
    missing,
    /** The map in its box. One keeps the words and the place it was made with, so `key` has them. */
    render(
      box: MixInput,
      key: string,
      picture: (dark: boolean, mix: MixInput<HTMLImageElement>) => RemixNode
    ) {
      // Another venue's or language's map starts on its preview while MapLibre draws it, and may
      // load where the previous one failed
      if (current !== undefined && key !== current) {
        if (state === 'ready') state = 'loading';
        else if (state === 'failed') state = 'idle';
      }
      current = key;
      // When a preview disappears while the map is still idle (for example, a filter that keeps the
      // same pins), load MapLibre immediately rather than leave an empty box
      if (mounted && !hasPreview() && state === 'idle') {
        clearTimeout(resting);
        state = 'loading';
      }
      return (
        <div
          hidden={missing()}
          mix={[
            box,
            watchPage,
            // MapLibre and the map's tiles are about 1 MB to download, so they're for a reader who
            // goes to use the map: a mouse that rests on it or is pressed, a tap, a second finger,
            // or the keyboard's focus. A mouse that crosses it, or a finger that lands on it on the
            // way down the page, isn't that.
            on('pointermove', (event) => {
              if (event.pointerType === 'touch') return;
              clearTimeout(resting);
              if (!onLink(event)) resting = window.setTimeout(activate, 150);
            }),
            on('pointerleave', () => clearTimeout(resting)),
            on('pointerdown', (event) => {
              clearTimeout(resting);
              if (onLink(event)) return;
              if (event.pointerType !== 'touch' || !event.isPrimary) activate();
            }),
            on('focusin', (event) => {
              // A mouse press also focuses a credit, before the click opens its link.
              if (event.target instanceof Element && event.target.matches(':focus-visible')) {
                activate();
              }
            }),
            on('click', (event) => {
              if (!onLink(event)) activate(true);
            }),
          ]}
        >
          {state !== 'ready' && (
            <>
              {hasPreview() &&
                !previewFailed() &&
                picture(dark, [checkPreview, on<HTMLImageElement>('error', previewError)])}
              <div mix={attribution}>
                <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
                  {handle.props.words.openMapTiles}
                </a>
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                  {handle.props.words.attribution}
                </a>
              </div>
            </>
          )}
          {(state === 'loading' || state === 'ready') && (
            <div
              key={key}
              inert={state === 'loading' || undefined}
              style={state === 'ready' ? undefined : { opacity: 0, pointerEvents: 'none' }}
              mix={[frame, options.styles, mount]}
            />
          )}
        </div>
      );
    },
  };
}
