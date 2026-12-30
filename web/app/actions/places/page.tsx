import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import { areasOf, asVenue, placesMapSnapshot, pointOf } from '@highforthis/shared/areas';
import type { PlacesMap } from '@highforthis/shared/shows-map';

import { mapPictures, viewsOf, type MapPictures } from '#/actions/shows/map.tsx';
import type { GraphQLClient } from '#/lib/graphql.ts';
import { englishIn } from '#/lib/locales.ts';
import { mapLibrary, mapWords } from '#/lib/maplibre-bundle.ts';
import { mapsLink } from '#/lib/maps-link.ts';
import { withEveryPage } from '#/lib/paging.ts';
import { EstablishmentType, SiteMap, type PlacesQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { lines } from '#/ui/lines.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { placesLinks } from '#/ui/places/nav.tsx';
import { externalUrl } from '#/ui/public/media.ts';
import { PlacesFilters } from '#/ui/public/places-filters.tsx';
import { ShowsMap } from '#/ui/public/shows-map.tsx';
import { cardGrid, label, quietButton, text, textLink } from '#/ui/public/styles.ts';
import { Tabs } from '#/ui/tabs.tsx';

const placesQuery = gql`
  query Places($after: String, $first: Int, $map: SiteMap!, $type: EstablishmentType) {
    establishments(after: $after, first: $first, type: $type) {
      edges {
        cursor
        node {
          id
          address
          city
          description
          slug
          title
          type
          website
          coordinates {
            latitude
            longitude
          }
          cuisine {
            id
            name
            slug
          }
          neighborhood {
            id
            name
            slug
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
    mapPreview(map: $map) {
      drawing
      path
    }
  }
`;

type Place = NonNullable<PlacesQuery['establishments']>['edges'][number]['node'];

const TYPES = {
  all: undefined,
  eats: EstablishmentType.Restaurant,
  drinks: EstablishmentType.Bar,
} satisfies Record<PlacesMap, EstablishmentType | undefined>;

const SITE_MAP = {
  all: SiteMap.Places,
  eats: SiteMap.PlacesEats,
  drinks: SiteMap.PlacesDrinks,
} satisfies Record<PlacesMap, SiteMap>;

/** Every place that one of the pages has, in the order of their names, and its map's preview */
export async function placesOn(gql: GraphQLClient, map: PlacesMap) {
  const load = (after?: string) =>
    gql.query<PlacesQuery>(placesQuery, {
      after,
      first: 200,
      map: SITE_MAP[map],
      type: TYPES[map],
    });
  const first = await load();
  const places = first.establishments
    ? await withEveryPage(first.establishments, async (after) => (await load(after)).establishments)
    : null;
  return { places: (places?.edges ?? []).map(({ node }) => node), preview: first.mapPreview };
}

const FILTERS = ['cuisine', 'neighborhood'] as const;
type Filters = Partial<Record<(typeof FILTERS)[number], string>>;

/** The filters in a page's address. One that none of its places has is left out. */
export function parseFilters(places: Place[], params: URLSearchParams): Filters {
  return Object.fromEntries(
    FILTERS.flatMap((name) => {
      const slug = params.get(name);
      return slug && places.some((place) => place[name]?.slug === slug) ? [[name, slug]] : [];
    })
  );
}

const matching = (places: Place[], filters: Filters) =>
  places.filter((place) =>
    FILTERS.every((name) => !filters[name] || place[name]?.slug === filters[name])
  );

/** What there is to pick in a filter: only what the other one leaves, and what's picked now */
function choicesFor(name: keyof Filters, places: Place[], filters: Filters) {
  const terms = [
    ...matching(places, { ...filters, [name]: undefined }),
    ...matching(places, { [name]: filters[name] }).slice(0, filters[name] ? 1 : 0),
  ].flatMap((place) => place[name] ?? []);
  return [...new Map(terms.map((term) => [term.slug, term])).values()]
    .toSorted((a, b) => a.name.localeCompare(b.name))
    .map(({ name: words, slug }) => ({ name: words, slug }));
}

/** The places a page shows, and the map's pictures of them when saved for this drawing. */
export function placesShown(
  places: Place[],
  filters: Filters,
  preview?: PlacesQuery['mapPreview']
) {
  const shown = matching(places, filters);
  const filtered = Object.keys(filters).length > 0;
  const snapshot = filtered
    ? undefined
    : placesMapSnapshot(
        shown.map(({ title, city, coordinates }) => ({ name: title, city, coordinates }))
      );
  return {
    shown,
    pictures: mapPictures(preview, snapshot),
  };
}

/** A place's own part of the page, which its pin on the map links to */
const idOf = ({ slug }: Place) => `place-${slug}`;

const list = css({ ...cardGrid, gap: '2.5rem 2rem', marginTop: '3rem' });
const place = css({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: '0.5rem',
  borderTop: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.08))',
  paddingTop: '1rem',
  // Under the header, with room to breathe
  scrollMarginTop: '5rem',
  '&:target': { borderTopColor: 'var(--pink)' },
});
const kind = css(label);
const name = css({ ...text.lg, fontWeight: 700, textWrap: 'balance' });
const description = css({ ...text.sm, textWrap: 'pretty' });
const detail = css({ ...text.sm, color: 'var(--muted)' });
const addressLink = css({ '&:hover': { color: 'var(--pink-text)', textDecoration: 'underline' } });
const website = css({ ...text.sm, ...textLink });
const nothing = css({ marginTop: '1rem', ...text.sm, color: 'var(--muted)' });
const clear = css({ ...quietButton, marginTop: '1rem' });

const TITLES = { all: 'nav.places', eats: 'nav.eats', drinks: 'nav.drinks' } as const;

/** The restaurants and bars we like: a map of them, and under it what each is and where. */
export function PlacesPage(
  handle: Handle<{
    map: PlacesMap;
    places: Place[];
    filters: Filters;
    pictures?: MapPictures;
    /** Whether the reader's last page was in the dark, which is the map this one starts with. */
    dark?: boolean;
    /** Whether the reader is on Android, where the links to a map are to Google's. */
    android?: boolean;
  }>
) {
  const app = getApp(handle);
  const { t, locale, pathname } = app;
  const english = englishIn(locale);

  return () => {
    const { map, places, filters, pictures, dark, android } = handle.props;
    const picked = new URLSearchParams(filters).toString();
    const shown = matching(places, filters);
    const about = ({ type, cuisine, neighborhood }: Place) =>
      [
        type === EstablishmentType.Bar ? t('places.bar') : t('places.restaurant'),
        cuisine?.name,
        neighborhood?.name,
      ]
        .filter(Boolean)
        .join(' · ');
    const pins = shown.flatMap((each) => {
      const point = pointOf(each);
      return point
        ? [{ ...point, name: each.title, href: `#${idOf(each)}`, place: about(each) }]
        : [];
    });
    const areas = areasOf(
      shown.map(({ title, city, coordinates }) => asVenue({ name: title, city, coordinates }))
    ).flatMap(({ name: area, bounds, shows }) =>
      bounds ? [{ label: `${area} (${shows})`, views: viewsOf(bounds) }] : []
    );
    const menus = [
      { name: 'cuisine', label: t('places.cuisine'), all: t('places.allCuisines') },
      { name: 'neighborhood', label: t('places.neighborhood'), all: t('places.allNeighborhoods') },
    ] as const;
    const offered = menus
      .map((menu) => ({
        ...menu,
        value: filters[menu.name],
        choices: choicesFor(menu.name, places, filters),
      }))
      .filter(({ choices }) => choices.length > 0);

    return (
      <article>
        <PageHeader
          display
          eyebrow={t('places.count', { count: shown.length })}
          title={t(TITLES[map])}
          // What's picked stays picked on the other kinds' pages, where they have it
          nav={
            <Tabs
              label={t('nav.places')}
              tabs={placesLinks(app).map((tab) => ({
                ...tab,
                href: picked ? `${tab.href}?${picked}` : tab.href,
              }))}
            />
          }
        >
          {offered.length > 0 && (
            <PlacesFilters
              action={pathname}
              filters={offered}
              hint={t('places.filterHint')}
              submit={t('places.filter')}
            />
          )}
        </PageHeader>
        {pins.length > 0 && (
          <ShowsMap
            library={mapLibrary}
            venues={pins}
            areas={areas}
            preview={pictures}
            dark={dark}
            plain
            words={{
              ...mapWords(t, t('places.map')),
              areas: t('map.areas'),
              failed: t('places.mapFailed'),
            }}
          />
        )}
        {places.length === 0 && <p mix={nothing}>{t('places.none')}</p>}
        {places.length > 0 && shown.length === 0 && (
          <>
            <p mix={nothing}>{t('places.noMatch')}</p>
            <Link href={pathname} mix={clear}>
              {t('places.clear')}
            </Link>
          </>
        )}
        {shown.length > 0 && (
          <ul mix={list}>
            {shown.map((each) => {
              const point = pointOf(each);
              const site = externalUrl(each.website);
              return (
                <li key={each.id} id={idOf(each)} mix={place}>
                  <p mix={kind}>{about(each)}</p>
                  <h2 mix={name}>{each.title}</h2>
                  {each.description && (
                    <p lang={english} mix={description}>
                      {lines(each.description)}
                    </p>
                  )}
                  {each.address && (
                    <p mix={detail}>
                      {point ? (
                        <a
                          href={mapsLink(
                            { name: each.title, address: each.address, ...point },
                            android
                          )}
                          target="_blank"
                          rel="noreferrer"
                          title={t('venues.openInMaps')}
                          mix={addressLink}
                        >
                          {lines(each.address)}
                        </a>
                      ) : (
                        lines(each.address)
                      )}
                    </p>
                  )}
                  {site && (
                    <a
                      href={site}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${t('places.website')}: ${each.title}`}
                      mix={website}
                    >
                      {t('places.website')} →
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </article>
    );
  };
}
