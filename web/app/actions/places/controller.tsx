import { createController } from 'remix/router';

import type { PlacesMap } from '@highforthis/shared/shows-map';

import { loadRootData, prefetchRootData, renderPage, siteUrl } from '#/actions/render-page.tsx';
import { mapPreloads } from '#/actions/shows/map.tsx';
import { readerMapTheme } from '#/actions/venue-map.ts';
import { isAndroid } from '#/lib/maps-link.ts';
import { ogCardImage } from '#/lib/shared-images.ts';
import { breadcrumbs } from '#/lib/structured-data.ts';
import type { AppContext } from '#/router.ts';
import { routes } from '#/routes.ts';

import { parseFilters, placesOn, placesShown, PlacesPage, wantsList } from './page.tsx';

const prefetch = [prefetchRootData()];

/** One of the places' pages: all of them, or one kind. */
async function renderPlaces(context: AppContext, map: PlacesMap) {
  const { t, locale, pages } = context;
  const [{ places, preview }, root] = await Promise.all([
    placesOn(context.gql, map),
    loadRootData(context),
  ]);
  const site = siteUrl(context, root);
  const [title, description, path] = {
    all: [t('nav.places'), t('places.description'), pages.places.index.href()],
    eats: [t('nav.eats'), t('places.eatsDescription'), pages.places.eats.href()],
    drinks: [t('nav.drinks'), t('places.drinksDescription'), pages.places.drinks.href()],
  }[map];
  const filters = parseFilters(places, context.url.searchParams);
  const { pictures } = placesShown(places, filters, preview);
  const theme = readerMapTheme(context.request);
  return renderPage(
    context,
    <PlacesPage
      map={map}
      places={places}
      filters={filters}
      listed={wantsList(context.url.searchParams)}
      pictures={pictures}
      dark={theme === 'dark'}
      android={isAndroid(context.request)}
    />,
    {
      title,
      description,
      image: ogCardImage(site, locale, 'places', title),
      preloads: mapPreloads(pictures?.[theme]),
      data:
        map === 'all'
          ? undefined
          : [
              breadcrumbs(site, [
                { name: t('nav.places'), path: pages.places.index.href() },
                { name: title, path },
              ]),
            ],
      // What a filter leaves is some of the page without it
      noindex: Object.keys(filters).length > 0,
    }
  );
}

export default createController(routes.places, {
  actions: {
    index: { middleware: prefetch, handler: (context) => renderPlaces(context, 'all') },
    eats: { middleware: prefetch, handler: (context) => renderPlaces(context, 'eats') },
    drinks: { middleware: prefetch, handler: (context) => renderPlaces(context, 'drinks') },
  },
});
