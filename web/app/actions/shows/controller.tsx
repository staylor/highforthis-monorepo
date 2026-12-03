import { gql } from 'graphql-tag';
import { css } from 'remix/component';
import { createController } from 'remix/router';

import {
  loadRootData,
  prefetchRootData,
  renderNotFound,
  renderPage,
  siteUrl,
} from '#/actions/render-page.tsx';
import { artworkImage } from '#/lib/shared-images.ts';
import { breadcrumbs, musicEvent } from '#/lib/structured-data.ts';
import { isYear } from '#/lib/year.ts';
import { routes } from '#/routes.ts';
import type {
  ShowQuery,
  ShowsHistoryPageQuery,
  ShowsHistoryQuery,
  ShowStatsQuery,
} from '#/types/graphql.ts';
import { Billing } from '#/ui/artist.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { colorTransition, pinkButton, text } from '#/ui/public/styles.ts';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import { Shows, ShowsList, showsHeadings } from '#/ui/shows/shows.tsx';
import { formatArtists, formatDay, formatSchedule, formatToday } from '#/ui/shows/utils.ts';

import {
  HISTORY_PAGE_SIZE,
  HistoryPage,
  HistoryRows,
  showsHistoryPageQuery,
  showsHistoryQuery,
} from './history.tsx';
import { everyUpcomingShow } from './lists.ts';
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

export default createController(routes.shows, {
  actions: {
    index: {
      middleware: prefetch,
      async handler(context) {
        const { t } = context;
        const shows = await everyUpcomingShow(context.gql);
        return renderPage(
          context,
          <article>
            <PageHeader
              display
              eyebrow={t('shows.today', { date: formatToday() })}
              title={t('shows.recommended')}
              nav={<ShowsNav />}
            />
            {shows?.edges.length ? (
              <Shows shows={shows} />
            ) : (
              <p mix={css({ ...text.sm, color: 'var(--muted)' })}>{t('shows.noRecommended')}</p>
            )}
          </article>,
          { title: t('shows.heading'), description: t('shows.description') }
        );
      },
    },

    list: {
      middleware: prefetch,
      async handler(context) {
        const { t } = context;
        const shows = await everyUpcomingShow(context.gql);
        return renderPage(
          context,
          <article>
            <PageHeader
              display
              eyebrow={t('shows.today', { date: formatToday() })}
              title={t('shows.recommended')}
              nav={<ShowsNav />}
            />
            {shows?.edges.length ? (
              <ShowsList shows={shows} />
            ) : (
              <p mix={css({ ...text.sm, color: 'var(--muted)' })}>{t('shows.noRecommended')}</p>
            )}
          </article>,
          {
            title: t('shows.heading'),
            description: t('shows.description'),
            // The calendar's shows, laid out another way: the same page to a search engine
            canonical: routes.shows.index.href(),
          }
        );
      },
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
        const { shows } = await context.gql.query<ShowsHistoryQuery>(showsHistoryQuery, {
          after: after ?? undefined,
          first: HISTORY_PAGE_SIZE,
          year: year ? Number(year) : undefined,
        });
        const count = shows?.count ?? shows?.edges.length ?? 0;
        const [since] = (shows?.years ?? []).toSorted((a, b) => a - b);
        // A year we went to nothing in is a page of nothing, with nothing to say of it
        const described = () => {
          if (count === 0) {
            return undefined;
          }
          if (year) {
            return t('shows.historyDescriptionIn', { count, year });
          }
          return since ? t('shows.historyDescription', { count, year: since }) : undefined;
        };
        return renderPage(context, shows ? <HistoryPage shows={shows} year={year} /> : null, {
          title: year ? t('shows.historyIn', { year }) : t('shows.history'),
          description: described(),
          // A later page goes on from one show, under an address that's only that show's place
          // in the list for now
          noindex: after !== null || count === 0,
        });
      },
    },

    // A page of the history after the first: only its rows, for the frame that loads it
    async historyPage(context) {
      const { year, view } = context.params;
      const after = context.url.searchParams.get('after');
      const previous = context.url.searchParams.get('previous');
      if ((year && !isYear(year)) || (view !== 'grid' && view !== 'list') || !after) {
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
            view={view}
            year={year}
            previous={previous && /^\d{4}-(0[1-9]|1[0-2])$/.test(previous) ? previous : undefined}
            label={context.t('shows.more')}
            headings={showsHeadings(context.t)}
          />
        ) : null,
        // Rows for a page that's already open, and not a page for a search result to open
        { headers: { 'X-Robots-Tag': 'noindex' } }
      );
    },

    stats: {
      middleware: prefetch,
      async handler(context) {
        const { entity } = context.params;
        if (entity !== 'artist' && entity !== 'venue') {
          return renderNotFound(context);
        }
        const data = await context.gql.query<ShowStatsQuery>(showStatsQuery, {
          entity: entity.toUpperCase(),
          leaders: LEADERS,
        });
        const { artists, shows, venues } = data.showTotals;
        return renderPage(context, <StatsPage entity={entity} data={data} />, {
          title: context.t(`entity.stats.${entity}`),
          description: context.t(`entity.stats.description.${entity}`, {
            artists: artists.toLocaleString('en-US'),
            shows: shows.toLocaleString('en-US'),
            venues: venues.toLocaleString('en-US'),
          }),
        });
      },
    },

    show: {
      middleware: prefetch,
      async handler(context) {
        const { t } = context;
        const [{ show }, root] = await Promise.all([
          context.gql.query<ShowQuery>(showQuery, { id: context.params.id }),
          loadRootData(context),
        ]);
        if (!show) {
          return renderNotFound(context);
        }
        const d = formatSchedule(show.schedule);
        const [artist] = show.artists;
        // Each artist on a line, linking to their page
        const artists = show.artists.map((each) => (
          <Link
            href={routes.artist.href({ slug: each.slug })}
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
            href={routes.venue.href({ slug: show.venue.slug })}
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
          date: formatDay(show.schedule),
        };
        const description = d.time
          ? t('shows.describedAt', { ...described, time: d.time })
          : t('shows.described', described);
        const image = artworkImage(artist?.appleMusic?.artwork, artist?.name ?? name);

        return renderPage(
          context,
          <article>
            <Billing name={artist?.name} data={artist?.appleMusic}>
              <PageHeader
                eyebrow={`${d.weekday}, ${d.monthName} ${d.day}, ${d.year}${d.time ? ' · ' + d.time : ''}`}
                title={show.title || (artists.length > 0 ? artists : venue)}
                styles={{ marginBottom: '1rem' }}
              />
              {show.title && artists.length > 0 && (
                <h2 mix={css({ marginBottom: '1rem', ...text.xl, fontWeight: 700 })}>{artists}</h2>
              )}
              {named && (
                <p mix={css({ ...text.xl, fontWeight: 600, color: 'var(--muted)' })}>{venue}</p>
              )}
              {show.url && (
                <a
                  href={show.url}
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
            data: [
              musicEvent(site, show, { name, description, image: image?.url }),
              breadcrumbs(site, [
                { name: t('shows.heading'), path: routes.shows.index.href() },
                { name: billed, path: routes.shows.show.href({ id: show.id }) },
              ]),
            ],
          }
        );
      },
    },
  },
});
