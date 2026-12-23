import { Cookie } from 'remix/headers';

import type { MapTheme } from '@highforthis/shared/map-style';

import { uploadUrl } from '#/ui/public/media.ts';

/**
 * The theme the reader's last page was in, which their next one starts its map in. The dark mode
 * switch keeps its choice where only the browser sees it, and tells the server with this cookie
 * (ui/public/dark-mode.tsx).
 */
export function readerMapTheme(request: Request): MapTheme {
  return Cookie.from(request.headers.get('cookie')).get('darkMode') === '1' ? 'dark' : 'light';
}

/** The pictures of a venue's map, once GraphQL has saved them (graphql/src/jobs/venue-maps.ts) */
export function venueMapPictures({ mapPreviewPath }: { mapPreviewPath: string | null }) {
  if (!mapPreviewPath) return undefined;
  return {
    light: uploadUrl(mapPreviewPath, 'light.webp'),
    dark: uploadUrl(mapPreviewPath, 'dark.webp'),
  };
}
