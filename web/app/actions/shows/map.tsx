import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import {
  areasOf,
  mapDrawing,
  pointOf,
  viewOf,
  type MapBounds,
  type ShowsMapSnapshot,
} from '@highforthis/shared/areas';
import {
  SHOWS_MAP_FRAMES,
  showsMapFrames,
  type MapView,
  type ShowsMapFrame,
} from '@highforthis/shared/shows-map';

import type { GraphQLClient } from '#/lib/graphql.ts';
import { mapLibrary, mapWords } from '#/lib/maplibre-bundle.ts';
import { withEveryPage } from '#/lib/paging.ts';
import type { ShowsMapQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { storedUrl } from '#/ui/public/media.ts';
import { ShowsMap, type MapVenue } from '#/ui/public/shows-map.tsx';
import { cardGrid, text, textLink } from '#/ui/public/styles.ts';
import { SectionHeader } from '#/ui/section-header.tsx';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import { formatArtists, formatDay, formatSchedule, formatShowLink } from '#/ui/shows/utils.ts';

const showsMapQuery = gql`
  query ShowsMap($after: String, $first: Int) {
    mapPreview(map: SHOWS) {
      drawing
      path
    }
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

/** The pictures a map starts with, once GraphQL has saved them for this drawing */
export function mapPictures(
  preview: { drawing: string; path: string } | null | undefined,
  snapshot: ShowsMapSnapshot | undefined
) {
  if (!preview || !snapshot || preview.drawing !== mapDrawing(snapshot)) return undefined;
  const picturesIn = (theme: 'light' | 'dark') =>
    Object.fromEntries(
      SHOWS_MAP_FRAMES.map((frame) => [
        frame,
        storedUrl(`${preview.path}/${frame}`, `${theme}.avif`),
      ])
    ) as Record<ShowsMapFrame, string>;
  return { light: picturesIn('light'), dark: picturesIn('dark') };
}

export type MapPictures = NonNullable<ReturnType<typeof mapPictures>>;

/** What a page has the browser fetch ahead: the picture its map starts with, in its own frame */
export const mapPreloads = (pictures?: Record<ShowsMapFrame, string>) =>
  SHOWS_MAP_FRAMES.map((frame) => ({
    src: pictures?.[frame],
    media: showsMapFrames[frame].media,
  }));

type Show = NonNullable<ShowsMapQuery['shows']>['edges'][number]['node'];

/** The venues with shows coming up, each with its own, the soonest first, and the map's preview */
export async function venuesWithShows(gql: GraphQLClient) {
  const load = (after?: string) => gql.query<ShowsMapQuery>(showsMapQuery, { after, first: 200 });
  const first = await load();
  const shows = first.shows
    ? await withEveryPage(first.shows, async (after) => (await load(after)).shows)
    : null;
  const byVenue = Map.groupBy(
    (shows?.edges ?? []).map(({ node }) => node),
    ({ venue }) => venue.id
  );
  const venues = Array.from(byVenue.values(), (held) => ({
    ...held[0].venue,
    shows: held.toSorted((a, b) => a.schedule.localDate.localeCompare(b.schedule.localDate)),
  }));
  return { venues, preview: first.mapPreview };
}

type VenueWithShows = Awaited<ReturnType<typeof venuesWithShows>>['venues'][number];

/** Where the map looks from to have an area in it, in each of its frames */
export const viewsOf = (bounds: MapBounds) =>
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
export function MapPage(
  handle: Handle<{ venues: VenueWithShows[]; pictures?: MapPictures; dark?: boolean }>
) {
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
          id: venue.slug,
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

    return (
      <article>
        <PageHeader
          display
          eyebrow={t('shows.mapEyebrow', { count: handle.props.venues.length })}
          title={t('shows.map')}
          nav={<ShowsNav />}
        />
        {areas.length === 0 && <p mix={detail}>{t('shows.noRecommended')}</p>}
        {onTheMap.length > 0 && (
          <ShowsMap
            library={mapLibrary}
            venues={pins}
            areas={onTheMap.map(({ label, bounds }) => ({ label, views: viewsOf(bounds) }))}
            preview={handle.props.pictures}
            dark={handle.props.dark}
            words={{
              ...mapWords(t, t('map.label')),
              areas: t('map.areas'),
              failed: t('map.failed'),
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
