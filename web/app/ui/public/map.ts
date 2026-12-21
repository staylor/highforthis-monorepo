import type * as MapLibreModule from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';

import type { Styles } from './styles.ts';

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
}

// OpenFreeMap's, which need no key
const STYLES = 'https://tiles.openfreemap.org/styles';

export const PINK = '#c20070';

export const isDark = () => document.documentElement.classList.contains('dark');
export const styleFor = (dark: boolean) => `${STYLES}/${dark ? 'dark' : 'positron'}`;

export function mapLocale(words: MapWords & { close?: string }) {
  return {
    'Map.Title': words.map,
    'NavigationControl.ZoomIn': words.zoomIn,
    'NavigationControl.ZoomOut': words.zoomOut,
    ...(words.close ? { 'Popup.Close': words.close } : {}),
    'AttributionControl.ToggleAttribution': words.credits,
    'CooperativeGesturesHandler.WindowsHelpText': words.scroll,
    'CooperativeGesturesHandler.MacHelpText': words.scrollOnMac,
    'CooperativeGesturesHandler.MobileHelpText': words.twoFingers,
  };
}

let stylesPromise: Promise<void> | undefined;

/**
 * MapLibre's own styles, once, in the layer the site's plain stylesheets are in, so that css()
 * wins over them.
 */
function loadStyles(href: string) {
  const id = 'map-styles';
  const existing = document.getElementById(id);
  if (existing) return stylesPromise ?? Promise.resolve();
  stylesPromise = new Promise<void>((resolve, reject) => {
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `@import url("${href}") layer(base);`;
    style.onload = () => resolve();
    style.onerror = () => {
      style.remove();
      stylesPromise = undefined;
      reject(new Error(`Could not load ${href}`));
    };
    document.head.append(style);
  });
  return stylesPromise;
}

/** Loads MapLibre and its stylesheet together. */
export async function loadMapLibre(library: MapLibrary) {
  const [maplibre] = await Promise.all([
    import(library.script) as Promise<MapLibre>,
    loadStyles(library.stylesheet),
  ]);
  return maplibre;
}

/** Switches the map between light and dark with the page, and cleans up on abort. */
export function followTheme(
  map: MapLibreMap,
  signal: AbortSignal,
  initial: boolean,
  onAbort?: () => void
) {
  let dark = initial;
  const theme = new MutationObserver(() => {
    const next = isDark();
    if (dark !== next) {
      dark = next;
      map.setStyle(styleFor(dark));
    }
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  signal.addEventListener('abort', () => {
    theme.disconnect();
    map.remove();
    onAbort?.();
  });
}

/** Common frame and control styles for MapLibre maps. */
export const mapFrame = {
  position: 'relative',
  overflow: 'hidden',
  fontFamily: 'inherit',
  border: '1px solid var(--card-border)',
  borderRadius: '0.75rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
  '@media (scripting: none)': { display: 'none' },
  '&[hidden]': { display: 'none' },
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
} satisfies Styles;
