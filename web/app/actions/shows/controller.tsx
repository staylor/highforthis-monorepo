import { gql } from 'graphql-tag';
import { css } from 'remix/component';
import { createRedirectResponse } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { calendarDate } from '@highforthis/shared/time';

import { HeadHints } from '#/actions/document-parts.tsx';
import { warmOptimizedImage } from '#/actions/image.ts';
import {
  loadRootData,
  prefetchRootData,
  renderNotFound,
  renderPage,
  siteUrl,
} from '#/actions/render-page.tsx';
import { showsMapPreviewUrls, warmShowsMap } from '#/actions/shows-map.ts';
import { readerMapTheme } from '#/actions/venue-map.ts';
import { areasOf } from '#/lib/areas.ts';
import type { SiteTFunction } from '#/lib/i18n.ts';
import { monthFrom } from '#/lib/month.ts';
import { artworkImage, ogCardImage } from '#/lib/shared-images.ts';
import { breadcrumbs, musicEvent } from '#/lib/structured-data.ts';
import { isYear } from '#/lib/year.ts';
import { routes, type Pages } from '#/routes.ts';
import type {
  ShowQuery,
  ShowsHistoryPageQuery,
  ShowsHistoryQuery,
  ShowStatsQuery,
} from '#/types/graphql.ts';
import { Billing } from '#/ui/artist.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { artistArtworkPicture, artworkUrl, externalUrl } from '#/ui/public/media.ts';
import { showsMapMedia } from '#/ui/public/shows-map.tsx';
import { colorTransition, pinkButton, text } from '#/ui/public/styles.ts';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import { Shows } from '#/ui/shows/shows.tsx';
import {
  formatArtists,
  formatDay,
  formatClock,
  formatMonth,
  formatShowDay,
  formatToday,
} from '#/ui/shows/utils.ts';

import { calendarMonths, CalendarPage } from './calendar.tsx';
import {
  HISTORY_PAGE_SIZE,
  HistoryPage,
  HistoryRows,
  showsHistoryPageQuery,
  showsHistoryQuery,
} from './history.tsx';
import { everyUpcomingShow } from './lists.ts';
import { MapPage, showsMapPins, venuesWithShows } from './map.tsx';
import { LEADERS, StatsPage, showStatsQuery } from './stats.tsx';

const showQuery = gql`
  query Show($id: String) {
    show(id: $id) {
      id
      title
      url
      artists {
        id
        name
        slug
        website
        appleMusic {
          id
          url
          artwork {
            url
          }
        }
      }
      schedule {
        localDate
        localTime
        startsAt
      }
      venue {
        id
        city
        name
        postalCode
        slug
        state
        streetAddress
        website
        coordinates {
          latitude
          longitude
        }
      }
    }
  }
`;

// The pages start the App query before running their own, so the two run together. The history's
// later pages are only rows, for a frame in the page, so they skip it.
const prefetch = [prefetchRootData()];

/** The way to one of the section's pages from the shows coming up, for a search result to show */
const trail = (
  { t, pages }: { t: SiteTFunction; pages: Pages },
  site: string,
  ...crumbs: { name: string; path: string }[]
) => breadcrumbs(site, [{ name: t('shows.heading'), path: pages.shows.index.href() }, ...crumbs]);

export default createController(routes.shows, {
  actions: {
    index: {
      middleware: prefetch,
      async handler(context) {
        const { t } = context;
        const [shows, root] = await Promise.all([
          everyUpcomingShow(context.gql),
          loadRootData(context),
        ]);
        const title = t('shows.heading');
        const showArtwork = shows?.edges
          .map(({ node }) => node.artists[0]?.appleMusic?.artwork?.url)
          .find(Boolean);
        return renderPage(
          context,
          <article>
            <PageHeader
              display
              eyebrow={t('shows.today', { date: formatToday(context.locale) })}
              title={t('shows.recommended')}
              nav={<ShowsNav />}
            />
            {shows?.edges.length ? (
              <Shows shows={shows} />
            ) : (
              <p mix={css({ ...text.sm, color: 'var(--muted)' })}>{t('shows.noRecommended')}</p>
            )}
          </article>,
          {
            title,
            description: t('shows.description'),
            image: ogCardImage(siteUrl(context, root), context.locale, 'shows', title),
            head: showArtwork ? <HeadHints origins={[artworkUrl(showArtwork, 64)]} /> : undefined,
          }
        );
      },
    },

    calendar: {
      middleware: prefetch,
      async handler(context) {
        const { t, locale, pages } = context;
        const { year, month } = context.params;
        const asked = year && month ? monthFrom(year, month) : undefined;
        if (year && !asked) {
          return renderNotFound(context);
        }
        const [upcoming, root] = await Promise.all([
          everyUpcomingShow(context.gql),
          loadRootData(context),
        ]);
        const shows = upcoming?.edges ?? [];
        const today = calendarDate(Date.now()).toString();
        const { first, last } = calendarMonths(shows, today);
        // The first month is at the calendar's own address alone, and a link to one that's over, or
        // after the last show, goes there too. Not for good: the first month is another in time.
        if (asked && (asked <= first || asked > last)) {
          return createRedirectResponse(pages.shows.calendar.href(), 302);
        }
        const site = siteUrl(context, root);
        const title = asked
          ? t('shows.calendarIn', { month: formatMonth({ localDate: `${asked}-01` }, locale) })
          : t('shows.calendar');
        return renderPage(
          context,
          <CalendarPage shows={shows} month={asked ?? first} today={today} />,
          {
            title,
            description: t('shows.calendarDescription'),
            image: ogCardImage(site, locale, 'shows', title),
            data: [
              trail(context, site, {
                name: t('shows.nav.calendar'),
                path: pages.shows.calendar.href(),
              }),
            ],
            // A month's page goes when the month does
            noindex: asked !== undefined,
          }
        );
      },
    },

    map: {
      middleware: prefetch,
      async handler(context) {
        const { t, locale, pages } = context;
        const [venues, root] = await Promise.all([
          venuesWithShows(context.gql),
          loadRootData(context),
        ]);
        const site = siteUrl(context, root);
        const title = t('shows.map');
        const mapTheme = readerMapTheme(context.request);
        const bounds = areasOf(venues).find((area) => area.bounds)?.bounds;
        const pins = showsMapPins(venues);
        const preview = bounds ? showsMapPreviewUrls(bounds, pins)[mapTheme] : undefined;
        if (bounds) warmShowsMap(bounds, pins, mapTheme);
        return renderPage(context, <MapPage venues={venues} dark={mapTheme === 'dark'} />, {
          title,
          description: t('shows.mapDescription'),
          image: ogCardImage(site, locale, 'shows', title),
          head: preview ? (
            <>
              <link
                rel="preload"
                as="image"
                href={preview.mobile}
                media={showsMapMedia.mobile}
                fetchPriority="high"
              />
              <link
                rel="preload"
                as="image"
                href={preview.desktop}
                media={showsMapMedia.desktop}
                fetchPriority="high"
              />
            </>
          ) : undefined,
          data: [trail(context, site, { name: t('shows.nav.map'), path: pages.shows.map.href() })],
        });
      },
    },

    // The list had this path too, when the shows were also in a grid. A link to it goes to the list
    // for good.
    list(context) {
      return createRedirectResponse(context.pages.shows.index.href(), 301);
    },

    // The shows we've been to, newest first, a page at a time. Each page ends with a lazy frame
    // that adds the next as it scrolls into view, or without JavaScript, a link to it (?after=).
    history: {
      middleware: prefetch,
      async handler(context) {
        const { t } = context;
        const { year } = context.params;
        if (year && !isYear(year)) {
          return renderNotFound(context);
        }
        const after = context.url.searchParams.get('after');
        const [{ shows }, root] = await Promise.all([
          context.gql.query<ShowsHistoryQuery>(showsHistoryQuery, {
            after: after ?? undefined,
            first: HISTORY_PAGE_SIZE,
            year: year ? Number(year) : undefined,
          }),
          loadRootData(context),
        ]);
        const count = shows?.count ?? shows?.edges.length ?? 0;
        const [since] = (shows?.years ?? []).toSorted((a, b) => a - b);
        // A year we went to nothing in is a page of nothing, with nothing to say of it
        const described = () => {
          if (count === 0) {
            return undefined;
          }
          if (year || (count === 1 && since)) {
            return t('shows.historyDescriptionIn', { count, year: year ?? since });
          }
          return since ? t('shows.historyDescription', { count, year: since }) : undefined;
        };
        const site = siteUrl(context, root);
        const title = year ? t('shows.historyIn', { year }) : t('shows.history');
        const showArtwork = shows?.edges
          .map(({ node }) => node.artists[0]?.appleMusic?.artwork?.url)
          .find(Boolean);
        return renderPage(context, shows ? <HistoryPage shows={shows} year={year} /> : null, {
          title,
          description: described(),
          image: ogCardImage(site, context.locale, 'history', title),
          head: showArtwork ? <HeadHints origins={[artworkUrl(showArtwork, 64)]} /> : undefined,
          data: [
            trail(
              context,
              site,
              { name: t('shows.nav.history'), path: context.pages.shows.history.href() },
              ...(year ? [{ name: year, path: context.pages.shows.history.href({ year }) }] : [])
            ),
          ],
          // A later page goes on from one show, under an address that's only that show's place
          // in the list for now
          noindex: after !== null || count === 0,
        });
      },
    },

    // A page of the history after the first: only its rows, for the frame that loads it
    async historyPage(context) {
      const { year } = context.params;
      const after = context.url.searchParams.get('after');
      const previous = context.url.searchParams.get('previous');
      if ((year && !isYear(year)) || !after) {
        return new Response('Not Found', { status: 404 });
      }
      const { shows } = await context.gql.query<ShowsHistoryPageQuery>(showsHistoryPageQuery, {
        after,
        first: HISTORY_PAGE_SIZE,
        year: year ? Number(year) : undefined,
      });
      return context.render(
        shows ? (
          <HistoryRows
            shows={shows}
            year={year}
            previousYear={previous && isYear(previous) ? Number(previous) : undefined}
            t={context.t}
            locale={context.locale}
          />
        ) : null,
        // Rows for a page that's already open, and not a page for a search result to open
        { headers: { 'X-Robots-Tag': 'noindex' } }
      );
    },

    // A page of the history that was open before it became one table asks for its next page by
    // the layout it had, and with the month it ended in where a page now gives the year. Its
    // frame follows this to the table, which goes under a list as it does under a table.
    historyPageBefore(context) {
      const { year, view } = context.params;
      const after = context.url.searchParams.get('after');
      const [, previous] =
        /^(\d{4})-\d{2}$/.exec(context.url.searchParams.get('previous') ?? '') ?? [];
      if ((year && !isYear(year)) || (view !== 'grid' && view !== 'list') || !after) {
        return new Response('Not Found', { status: 404 });
      }
      return createRedirectResponse(
        context.pages.shows.historyPage.href({ year }, { searchParams: { after, previous } }),
        301
      );
    },

    stats: {
      middleware: prefetch,
      async handler(context) {
        const { entity } = context.params;
        if (entity !== 'artist' && entity !== 'venue') {
          return renderNotFound(context);
        }
        const [data, root] = await Promise.all([
          context.gql.query<ShowStatsQuery>(showStatsQuery, {
            entity: entity.toUpperCase(),
            leaders: LEADERS,
          }),
          loadRootData(context),
        ]);
        const site = siteUrl(context, root);
        const title = context.t(entity === 'artist' ? 'entity.stats.artist' : 'entity.stats.venue');
        const leaderArtwork =
          entity === 'artist'
            ? data.leaders
                .map(({ entity: item }) =>
                  'appleMusic' in item ? item.appleMusic?.artwork?.url : null
                )
                .find(Boolean)
            : undefined;
        return renderPage(context, <StatsPage entity={entity} data={data} />, {
          title,
          description: context.t(
            entity === 'artist'
              ? 'entity.stats.description.artist'
              : 'entity.stats.description.venue'
          ),
          image: ogCardImage(
            site,
            context.locale,
            entity === 'artist' ? 'stats-artist' : 'stats-venue',
            title
          ),
          head: leaderArtwork ? (
            <HeadHints origins={[artworkUrl(leaderArtwork, 440)]} />
          ) : undefined,
          data: [
            trail(context, site, {
              name: title,
              path: context.pages.shows.stats.href({ entity }),
            }),
          ],
        });
      },
    },

    show: {
      middleware: prefetch,
      async handler(context) {
        const { t, locale, pages } = context;
        const [{ show }, root] = await Promise.all([
          context.gql.query<ShowQuery>(showQuery, { id: context.params.id }),
          loadRootData(context),
        ]);
        if (!show) {
          return renderNotFound(context);
        }
        const time = show.schedule.localTime ? formatClock(show.schedule.localTime, locale) : null;
        const [artist] = show.artists;
        // Each artist on a line, linking to their page
        const artists = show.artists.map((each) => (
          <Link
            href={pages.artist.href({ slug: each.slug })}
            mix={css({
              display: 'block',
              color: 'inherit',
              '&:hover': { color: 'var(--pink-text)' },
            })}
          >
            {each.name} →
          </Link>
        ));
        // Where it is, which is also what a show without a title or artists goes by
        const venue = (
          <Link
            href={pages.venue.href({ slug: show.venue.slug })}
            mix={css({
              color: 'inherit',
              ...colorTransition,
              '&:hover': { color: 'var(--pink-text)' },
            })}
          >
            {show.venue.name}
          </Link>
        );
        const named = Boolean(show.title) || artists.length > 0;

        // What a search result says of it: who at where, with the date in its title, since an
        // artist's nights at one venue are otherwise all called the same
        const site = siteUrl(context, root);
        const name = formatArtists(show);
        const billed = named ? t('shows.at', { name, venue: show.venue.name }) : show.venue.name;
        const place = [show.venue.city, show.venue.state].filter(Boolean).join(', ');
        const described = {
          show: place ? `${billed}, ${place}` : billed,
          date: formatDay(show.schedule, locale),
        };
        const description = time
          ? t('shows.describedAt', { ...described, time })
          : t('shows.described', described);
        const image = artworkImage(artist?.appleMusic?.artwork, artist?.name ?? name);
        const preload = artist?.appleMusic?.artwork?.url
          ? artistArtworkPicture(artist.appleMusic.artwork.url)
          : undefined;
        warmOptimizedImage(preload?.src);
        if (artist?.appleMusic?.artwork?.url) {
          warmOptimizedImage(artworkUrl(artist.appleMusic.artwork.url, 525));
        }
        const ticketUrl = externalUrl(show.url);

        return renderPage(
          context,
          <article>
            <Billing name={artist?.name} data={artist?.appleMusic}>
              <PageHeader
                eyebrow={[formatShowDay(show.schedule, locale), time].filter(Boolean).join(' · ')}
                title={show.title || (artists.length > 0 ? artists : venue)}
                styles={{ marginBottom: '1rem' }}
              />
              {show.title && artists.length > 0 && (
                <h2 mix={css({ marginBottom: '1rem', ...text.xl, fontWeight: 700 })}>{artists}</h2>
              )}
              {named && (
                <p mix={css({ ...text.xl, fontWeight: 600, color: 'var(--muted)' })}>{venue}</p>
              )}
              {ticketUrl && (
                <a
                  href={ticketUrl}
                  target="_blank"
                  rel="noreferrer"
                  mix={css({ ...pinkButton, marginTop: '1.5rem' })}
                >
                  {t('shows.website')} →
                </a>
              )}
            </Billing>
          </article>,
          {
            title: t('shows.titled', { show: billed, date: described.date }),
            description,
            image,
            head: preload ? <HeadHints preload={preload} /> : undefined,
            data: [
              musicEvent(site, pages, show, { name, description, image: image?.url }),
              breadcrumbs(site, [
                { name: t('shows.heading'), path: pages.shows.index.href() },
                { name: billed, path: pages.shows.show.href({ id: show.id }) },
              ]),
            ],
          }
        );
      },
    },
  },
});
