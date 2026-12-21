import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import { showsMapPreviewUrls } from '#/actions/shows-map.ts';
import { areasOf, pointOf } from '#/lib/areas.ts';
import type { GraphQLClient } from '#/lib/graphql.ts';
import { mapLibrary, mapWords } from '#/lib/maplibre-bundle.ts';
import { everyPage } from '#/lib/paging.ts';
import { viewOf } from '#/lib/shows-map-drawing.ts';
import type { ShowsMapQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import {
  SHOWS_MAP_FRAMES,
  type MapView,
  type ShowsMapFrame,
  type ShowsMapPin,
} from '#/ui/public/shows-map-pins.ts';
import { ShowsMap, type MapVenue } from '#/ui/public/shows-map.tsx';
import { cardGrid, text, textLink } from '#/ui/public/styles.ts';
import { SectionHeader } from '#/ui/section-header.tsx';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import { formatArtists, formatDay, formatSchedule, formatShowLink } from '#/ui/shows/utils.ts';

const showsMapQuery = gql`
  query ShowsMap($after: String, $first: Int) {
    shows(after: $after, first: $first, latest: true) {
      edges {
        cursor
        node {
          id
          title
          url
          artists {
            id
            name
            slug
          }
          schedule {
            localDate
          }
          venue {
            id
            city
            name
            slug
            state
            coordinates {
              latitude
              longitude
            }
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

type Show = NonNullable<ShowsMapQuery['shows']>['edges'][number]['node'];

/** The venues with shows coming up, each with its own, the soonest first */
export async function venuesWithShows(gql: GraphQLClient) {
  const shows = await everyPage(
    async (after) => (await gql.query<ShowsMapQuery>(showsMapQuery, { after, first: 200 })).shows
  );
  const byVenue = Map.groupBy(
    (shows?.edges ?? []).map(({ node }) => node),
    ({ venue }) => venue.id
  );
  return Array.from(byVenue.values(), (held) => ({
    ...held[0].venue,
    shows: held.toSorted((a, b) => a.schedule.localDate.localeCompare(b.schedule.localDate)),
  }));
}

type VenueWithShows = Awaited<ReturnType<typeof venuesWithShows>>[number];

/** The pins of the venues that are on the map, for the preview */
function showsMapPins(venues: readonly VenueWithShows[]): ShowsMapPin[] {
  return venues.flatMap((venue) => {
    const point = pointOf(venue);
    if (!point) return [];
    return [{ ...point, shows: venue.shows.length, name: venue.name }];
  });
}

/** What the preview is drawn from: its area, and the pins. There's none without a venue on the map. */
export function showsMapSnapshot(venues: readonly VenueWithShows[]) {
  const bounds = areasOf(venues).find((area) => area.bounds)?.bounds;
  return bounds ? { bounds, pins: showsMapPins(venues) } : undefined;
}

/** Where the map looks from to have an area in it, in each of its frames */
const viewsOf = (bounds: [number, number, number, number]) =>
  Object.fromEntries(SHOWS_MAP_FRAMES.map((frame) => [frame, viewOf(bounds, frame)])) as Record<
    ShowsMapFrame,
    MapView
  >;

const placeOf = ({ city, state }: Show['venue']) => [city, state].filter(Boolean).join(', ');

const area = css({ marginTop: '3rem' });
const venues = css({ ...cardGrid, gap: '1.25rem 1.5rem' });
const venueName = css({ ...textLink, fontWeight: 600 });
const detail = css({ ...text.sm, color: 'var(--muted)' });

/** Where the shows coming up are: a map of their venues, and under it the venues by area. */
export function MapPage(handle: Handle<{ venues: VenueWithShows[]; dark?: boolean }>) {
  const { t, locale, pages } = getApp(handle);

  return () => {
    const areas = areasOf(handle.props.venues);
    const onTheMap = areas.flatMap(({ name, bounds, shows }) =>
      bounds ? [{ label: `${name} (${shows})`, bounds }] : []
    );
    const pins = handle.props.venues.flatMap((venue): MapVenue[] => {
      const point = pointOf(venue);
      if (!point) return [];
      return [
        {
          ...point,
          name: venue.name,
          href: pages.venue.href({ slug: venue.slug }),
          place: placeOf(venue),
          shows: venue.shows.map((show) => ({
            date: formatSchedule(show.schedule, locale).formatted,
            name: formatArtists(show),
            href: formatShowLink(show, locale),
          })),
        },
      ];
    });
    const preview =
      onTheMap.length > 0
        ? showsMapPreviewUrls(onTheMap[0].bounds, showsMapPins(handle.props.venues))
        : undefined;

    return (
      <article>
        <PageHeader
          display
          eyebrow={t('shows.mapEyebrow', { count: handle.props.venues.length })}
          title={t('shows.map')}
          nav={<ShowsNav />}
        />
        {areas.length === 0 && <p mix={detail}>{t('shows.noRecommended')}</p>}
        {onTheMap.length > 0 && preview && (
          <ShowsMap
            library={mapLibrary}
            venues={pins}
            areas={onTheMap.map(({ label, bounds }) => ({ label, views: viewsOf(bounds) }))}
            preview={preview}
            dark={handle.props.dark}
            words={{
              ...mapWords(t, t('map.label')),
              areas: t('map.areas'),
              attribution: t('map.attribution'),
              openMapTiles: t('map.openMapTiles'),
              failed: t('map.failed'),
              close: t('map.close'),
            }}
          />
        )}
        {areas.map(({ name, venues: nearby, shows }) => (
          <section mix={area}>
            <SectionHeader label={name} note={t('shows.count', { count: shows })} />
            <ul mix={venues}>
              {nearby.map((venue) => (
                <li>
                  <Link mix={venueName} href={pages.venue.href({ slug: venue.slug })}>
                    {venue.name}
                  </Link>
                  <p mix={detail}>{placeOf(venue)}</p>
                  <p mix={detail}>
                    {t('shows.count', { count: venue.shows.length })} ·{' '}
                    {t('shows.next', { date: formatDay(venue.shows[0].schedule, locale) })}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </article>
    );
  };
}
