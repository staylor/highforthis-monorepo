export type MapTheme = 'light' | 'dark';

// OpenFreeMap's, which need no key
const STYLES = 'https://tiles.openfreemap.org/styles';

export const PINK = '#c20070';

/** The address of the style of the site's maps */
export const styleFor = (dark: boolean) => `${STYLES}/${dark ? 'dark' : 'positron'}`;
