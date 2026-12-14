import { gql } from 'graphql-tag';
import { css, Frame, type Handle } from 'remix/component';

import type { SiteTFunction } from '#/lib/i18n.ts';
import type { Locale } from '#/lib/locales.ts';
import { pagesIn } from '#/routes.ts';
import type { ShowsGrid_ShowsFragment, ShowsHistoryQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { pinkButton, text, textLink } from '#/ui/public/styles.ts';
import { YearSelect } from '#/ui/public/year-select.tsx';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import { ShowsTable, showsGridFragment } from '#/ui/shows/shows.tsx';

/** How many shows the history loads at a time, newest first, as it scrolls */
export const HISTORY_PAGE_SIZE = 50;

// The first page, with how many shows there are and which years they're from
export const showsHistoryQuery = gql`
  query ShowsHistory($after: String, $first: Int, $year: Int) {
    shows(after: $after, attended: true, first: $first, year: $year) {
      ...ShowsGrid_shows
      count
      years
    }
  }
  ${showsGridFragment}
`;

// Each page after it, for the lazy frame at the end of the one before
export const showsHistoryPageQuery = gql`
  query ShowsHistoryPage($after: String, $first: Int, $year: Int) {
    shows(after: $after, attended: true, first: $first, year: $year) {
      ...ShowsGrid_shows
    }
  }
  ${showsGridFragment}
`;

const moreStyle = css({ paddingBlock: '1.5rem', textAlign: 'center' });
const moreLink = css(pinkButton);

/** The shows we've been to, or one year's, a page at a time, and a menu of the years. */
export function HistoryPage(
  handle: Handle<{ shows: NonNullable<ShowsHistoryQuery['shows']>; year?: string }>
) {
  const { t, locale, pages } = getApp(handle);

  return () => {
    const { shows, year } = handle.props;
    const count = shows.count ?? shows.edges.length;
    const years = (shows.years ?? []).map((choice) => ({
      year: choice,
      href: pages.shows.history.href({ year: String(choice) }),
    }));
    const allYears = pages.shows.history.href();
    return (
      <article>
        <PageHeader
          display
          eyebrow={
            year ? t('shows.attendedIn', { count, year }) : t('shows.attended.heading', { count })
          }
          title={t('shows.historyHeading')}
          lede={
            year && (
              <Link mix={css({ ...text.sm, fontWeight: 600, ...textLink })} href={allYears}>
                ← {t('shows.viewFullHistory')}
              </Link>
            )
          }
          nav={<ShowsNav />}
        >
          {years.length > 0 && (
            <YearSelect
              value={year ?? ''}
              label={t('shows.byYear')}
              hint={t('nav.yearHint')}
              placeholder={t('nav.years')}
              years={years}
              allHref={allYears}
            />
          )}
        </PageHeader>
        <HistoryRows shows={shows} year={year} t={t} locale={locale} />
      </article>
    );
  };
}

/** The first table, or a further page from a lazy frame, with its own link to the next. */
export function HistoryRows(
  handle: Handle<{
    shows: ShowsGrid_ShowsFragment;
    year?: string;
    previousYear?: number;
    t: SiteTFunction;
    /** The language of the page the rows are for: a frame's rows have no page of their own */
    locale: Locale;
  }>
) {
  return () => {
    const { shows, year, previousYear, t, locale } = handle.props;
    const last = shows.pageInfo.hasNextPage ? shows.edges.at(-1) : undefined;
    const pages = pagesIn(locale).shows;
    return (
      <>
        <ShowsTable
          shows={shows}
          locale={locale}
          t={t}
          showMonths={false}
          newestFirst
          previousYear={previousYear}
        />
        {last && (
          <Frame
            src={pages.historyPage.href(
              { year },
              {
                searchParams: {
                  after: last.cursor,
                  previous: last.node.schedule.localDate.slice(0, 4),
                },
              }
            )}
            loading="lazy"
            fallback={
              <p mix={moreStyle}>
                <a
                  href={pages.history.href({ year }, { searchParams: { after: last.cursor } })}
                  mix={moreLink}
                >
                  {t('shows.more')} →
                </a>
              </p>
            }
          />
        )}
      </>
    );
  };
}
