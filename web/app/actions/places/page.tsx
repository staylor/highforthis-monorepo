import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import { areasOf, asVenue, placesMapSnapshot, pointOf } from '@highforthis/shared/areas';
import type { PlacesMap } from '@highforthis/shared/shows-map';

import { mapPictures, viewsOf, type MapPictures } from '#/actions/shows/map.tsx';
import type { GraphQLClient } from '#/lib/graphql.ts';
import { englishIn, FORMATS, type Locale } from '#/lib/locales.ts';
import { mapLibrary, mapWords } from '#/lib/maplibre-bundle.ts';
import { mapsLink } from '#/lib/maps-link.ts';
import { withEveryPage } from '#/lib/paging.ts';
import { EstablishmentType, SiteMap, type PlacesQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { lines } from '#/ui/lines.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { placesLinks } from '#/ui/places/nav.tsx';
import { aboutPlace, PlacePicture } from '#/ui/places/place.tsx';
import { externalUrl } from '#/ui/public/media.ts';
import { PlacesFilters } from '#/ui/public/places-filters.tsx';
import { ShowsMap } from '#/ui/public/shows-map.tsx';
import { cardGrid, label, pinkButton, quietButton, text, textLink } from '#/ui/public/styles.ts';
import { SectionHeader } from '#/ui/section-header.tsx';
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
          emoji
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
            emoji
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
type Filters = Partial<Record<(typeof FILTERS)[number], string>> & {
  /** One place alone, which a search's result opens */
  place?: string;
};

/** Whether a page's address asks for the list of every place: /places?view=all */
export const wantsList = (params: URLSearchParams) => params.get('view') === 'all';

/** The filters in a page's address. One that none of its places has is left out. */
export function parseFilters(places: Place[], params: URLSearchParams): Filters {
  const only = places.find(({ slug }) => slug === params.get('place'));
  if (only) return { place: only.slug };
  return Object.fromEntries(
    FILTERS.flatMap((name) => {
      const slug = params.get(name);
      return slug && places.some((place) => place[name]?.slug === slug) ? [[name, slug]] : [];
    })
  );
}

const matching = (places: Place[], filters: Filters) =>
  places.filter(
    (place) =>
      (!filters.place || place.slug === filters.place) &&
      FILTERS.every((name) => !filters[name] || place[name]?.slug === filters[name])
  );

/** What there is to pick in a filter: only what the other one leaves, and what's picked now */
function choicesFor(
  name: (typeof FILTERS)[number],
  places: Place[],
  filters: Filters,
  locale: Locale
) {
  const terms = [
    ...matching(places, { ...filters, place: undefined, [name]: undefined }),
    ...matching(places, { [name]: filters[name] }).slice(0, filters[name] ? 1 : 0),
  ].flatMap((place) => place[name] ?? []);
  return [...new Map(terms.map((term) => [term.slug, term])).values()]
    .toSorted((a, b) => a.name.localeCompare(b.name, FORMATS[locale]))
    .map(({ name: words, slug }) => ({ name: words, slug }));
}

/** The cuisines or the neighborhoods to browse by, those with the most places first */
function termsOf(name: (typeof FILTERS)[number], places: Place[], locale: Locale) {
  const terms = Map.groupBy(
    places.filter((place) => place[name]),
    (place) => place[name]!.slug
  );
  return Array.from(terms, ([slug, held]) => ({
    slug,
    name: held[0][name]!.name,
    emoji: name === 'cuisine' ? held[0].cuisine?.emoji : undefined,
    count: held.length,
  })).toSorted((a, b) => b.count - a.count || a.name.localeCompare(b.name, FORMATS[locale]));
}

/** Every place by its neighborhood, in the order of their names. Those without one are last. */
function byNeighborhood(places: Place[], locale: Locale) {
  const groups = Map.groupBy(places, (place) => place.neighborhood?.slug);
  return Array.from(groups, ([slug, held]) => ({
    slug,
    name: held[0].neighborhood?.name,
    places: held,
  })).toSorted((a, b) =>
    a.name && b.name
      ? a.name.localeCompare(b.name, FORMATS[locale])
      : Number(!a.name) - Number(!b.name)
  );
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

const section = css({ marginTop: '3rem', overflowWrap: 'anywhere' });
const terms = css({ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' });
const term = css(quietButton);
const termCount = css({ color: 'var(--pink-text)', fontVariantNumeric: 'tabular-nums' });
const list = css({ ...cardGrid, gap: '2.5rem 2rem', overflowWrap: 'anywhere' });
const place = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '0.5rem',
  borderTop: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.08))',
  paddingTop: '1rem',
});
const columns = css({ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' });
const textColumn = css({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: '0.5rem',
});
const kind = css(label);
const name = css({ ...text.lg, fontWeight: 700, textWrap: 'balance' });
const description = css({ ...text.sm, textWrap: 'pretty' });
const detail = css({ ...text.sm, color: 'var(--muted)' });
const addressLink = css({ '&:hover': { color: 'var(--pink-text)', textDecoration: 'underline' } });
const website = css({ ...text.sm, ...textLink });
const nothing = css({ marginTop: '1rem', ...text.sm, color: 'var(--muted)' });
const clear = css({ ...quietButton, marginTop: '1rem' });
const filteredList = css({ marginTop: '2rem' });
const opened = css({ marginBottom: '2rem' });
const viewAll = css({ ...pinkButton, marginTop: '3rem' });

const TITLES = { all: 'nav.places', eats: 'nav.eats', drinks: 'nav.drinks' } as const;

/** What each of some places is, and where */
function PlacesList(
  handle: Handle<{
    places: Place[];
    android?: boolean;
    /** Whether they're under a heading of their own */
    grouped?: boolean;
  }>
) {
  const { t, locale } = getApp(handle);
  const english = englishIn(locale);

  return () => {
    const { places, android, grouped } = handle.props;
    return (
      <ul mix={list}>
        {places.map((each) => {
          const point = pointOf(each);
          const site = externalUrl(each.website);
          return (
            <li key={each.id} mix={place}>
              <p mix={kind}>{aboutPlace(each, t)}</p>
              <div mix={columns}>
                <PlacePicture emoji={each.emoji} />
                <div mix={textColumn}>
                  {grouped ? <h3 mix={name}>{each.title}</h3> : <h2 mix={name}>{each.title}</h2>}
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
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    );
  };
}

/**
 * The restaurants and bars we like: a map of them, and under it the cuisines and neighborhoods to
 * browse by. A filter has what each of its places is and where, and so does the list of them all.
 */
export function PlacesPage(
  handle: Handle<{
    map: PlacesMap;
    places: Place[];
    filters: Filters;
    /** Whether every place is listed, without a filter */
    listed?: boolean;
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
  const formatCount = new Intl.NumberFormat(FORMATS[locale]);

  return () => {
    const { map, places, filters, listed, pictures, dark, android } = handle.props;
    const picked = new URLSearchParams(filters).toString();
    const shown = matching(places, filters);
    const pins = shown.flatMap((each) => {
      const point = pointOf(each);
      if (!point) return [];
      const { slug, title, description: words, address } = each;
      const site = externalUrl(each.website);
      const about = {
        ...(words && { description: words }),
        ...(address && {
          address: { text: address, href: mapsLink({ name: title, address, ...point }, android) },
        }),
        ...(site && { website: site }),
      };
      return [
        {
          ...point,
          id: slug,
          name: title,
          emoji: each.emoji,
          place: aboutPlace(each, t),
          ...(Object.keys(about).length > 0 && { about }),
        },
      ];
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
        choices: choicesFor(menu.name, places, filters, locale),
      }))
      .filter(({ choices }) => choices.length > 0);
    const browsing = (
      [
        { name: 'cuisine', heading: t('places.cuisines') },
        { name: 'neighborhood', heading: t('places.neighborhoods') },
      ] as const
    )
      .map((by) => ({ ...by, terms: termsOf(by.name, places, locale) }))
      .filter((by) => by.terms.length > 0);
    const grouped = places.some(({ neighborhood }) => neighborhood);
    // Without anything to browse by, there's only the list
    const browse = !picked && !listed && browsing.length > 0;

    return (
      <article>
        <PageHeader
          display
          eyebrow={t('places.count', { count: shown.length })}
          title={t(TITLES[map])}
          // What's picked stays picked on the other kinds' pages, where they have it; ?view=all
          // carries across sibling tabs too, while the active tab returns to browse view.
          nav={
            <Tabs
              label={t('nav.places')}
              tabs={placesLinks(app).map((tab) => ({
                ...tab,
                href: picked
                  ? `${tab.href}?${picked}`
                  : listed && !tab.current
                    ? `${tab.href}?view=all`
                    : tab.href,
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
        {/* What a search opened is what the page is for, so it's ahead of the map */}
        {filters.place && (
          <div mix={opened}>
            <PlacesList places={shown} android={android} />
          </div>
        )}
        {pins.length > 0 && (
          <ShowsMap
            library={mapLibrary}
            venues={pins}
            areas={areas}
            preview={pictures}
            dark={dark}
            plain
            descriptionLang={english}
            words={{
              ...mapWords(t, t('places.map')),
              areas: t('map.areas'),
              failed: t('places.mapFailed'),
              openInMaps: t('venues.openInMaps'),
              website: t('places.website'),
            }}
          />
        )}
        {places.length === 0 && <p mix={nothing}>{t('places.none')}</p>}
        {browse && (
          <>
            {browsing.map((by) => (
              <section key={by.name} mix={section}>
                <SectionHeader label={by.heading} />
                <ul mix={terms}>
                  {by.terms.map(({ slug, name: words, emoji, count }) => (
                    <li key={slug}>
                      <Link
                        href={`${pathname}?${new URLSearchParams({ [by.name]: slug })}`}
                        mix={term}
                      >
                        {emoji && <span aria-hidden="true">{emoji}</span>}
                        {words} <span mix={termCount}>{formatCount.format(count)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Link href={`${pathname}?view=all`} mix={viewAll}>
              {t('places.viewAll', { count: places.length })}
            </Link>
          </>
        )}
        {picked && (
          <>
            {shown.length === 0 && <p mix={nothing}>{t('places.noMatch')}</p>}
            <Link href={pathname} mix={clear}>
              {t('places.clear')}
            </Link>
            {shown.length > 0 && !filters.place && (
              <div mix={filteredList}>
                <PlacesList places={shown} android={android} />
              </div>
            )}
          </>
        )}
        {!picked &&
          !browse &&
          byNeighborhood(places, locale).map((group) => (
            <section key={group.slug ?? ''} mix={section}>
              {grouped && (
                <SectionHeader
                  label={group.name ?? t('places.elsewhere')}
                  note={t('places.count', { count: group.places.length })}
                />
              )}
              <PlacesList places={group.places} android={android} grouped={grouped} />
            </section>
          ))}
      </article>
    );
  };
}
