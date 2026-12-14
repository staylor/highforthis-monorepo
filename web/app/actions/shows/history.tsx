import { gql } from 'graphql-tag';
import { css, Frame, type Handle } from 'remix/component';

import type { Locale } from '#/lib/locales.ts';
import { pagesIn } from '#/routes.ts';
import type { ShowsGrid_ShowsFragment, ShowsHistoryQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { pinkButton, text, textLink } from '#/ui/public/styles.ts';
import { YearSelect } from '#/ui/public/year-select.tsx';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import {
  Shows,
  ShowsListItems,
  ShowsTable,
  showsGridFragment,
  type ShowsHeadings,
  type ShowsView,
} from '#/ui/shows/shows.tsx';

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

/** Where the history goes on from a page that has another after it */
interface NextPage {
  year?: string;
  after: string;
  /** The page's last calendar month, so the next doesn't head its year again */
  previous: string;
}

function nextPage(shows: ShowsGrid_ShowsFragment, year?: string): NextPage | undefined {
  const last = shows.edges.at(-1);
  if (!shows.pageInfo.hasNextPage || !last) {
    return undefined;
  }
  return { year, after: last.cursor, previous: last.node.schedule.localDate.slice(0, 7) };
}

const moreStyle = css({ paddingBlock: '1.5rem', textAlign: 'center' });
const moreLink = css(pinkButton);

/**
 * The next page, in a frame that loads as it nears the screen and adds the page after that the
 * same way. Until then, and without JavaScript, it's a link to that page.
 */
function MoreShows(
  handle: Handle<{ next: NextPage; view: ShowsView; label: string; locale: Locale }>
) {
  return () => {
    const { next, view, label, locale } = handle.props;
    const { year, after, previous } = next;
    const { shows } = pagesIn(locale);
    return (
      <Frame
        src={shows.historyPage.href({ year, view }, { searchParams: { after, previous } })}
        loading="lazy"
        fallback={
          <p mix={moreStyle}>
            <a href={shows.history.href({ year }, { searchParams: { after } })} mix={moreLink}>
              {label} →
            </a>
          </p>
        }
      />
    );
  };
}

/** The shows we've been to, or one year's, a page at a time, and a menu of the years. */
export function HistoryPage(
  handle: Handle<{ shows: NonNullable<ShowsHistoryQuery['shows']>; year?: string }>
) {
  const { t, locale, pages } = getApp(handle);

  return () => {
    const { shows, year } = handle.props;
    const next = nextPage(shows, year);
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
        <Shows
          shows={shows}
          showMonths={false}
          newestFirst
          more={(view) =>
            next && <MoreShows next={next} view={view} label={t('shows.more')} locale={locale} />
          }
        />
      </article>
    );
  };
}

/**
 * A page of the history after the first, for the lazy frame at the end of the page before it: a
 * table under that page's table, or shows that go on in its list.
 */
export function HistoryRows(
  handle: Handle<{
    shows: ShowsGrid_ShowsFragment;
    view: ShowsView;
    year?: string;
    previous?: string;
    label: string;
    headings: ShowsHeadings;
    /** The language of the page the rows are for: a frame's rows have no page of their own */
    locale: Locale;
  }>
) {
  return () => {
    const { shows, view, year, previous, label, headings, locale } = handle.props;
    const next = nextPage(shows, year);
    const more = next && <MoreShows next={next} view={view} label={label} locale={locale} />;
    return view === 'grid' ? (
      <>
        <ShowsTable
          shows={shows}
          locale={locale}
          headings={headings}
          showMonths={false}
          newestFirst
          previous={previous}
        />
        {more}
      </>
    ) : (
      <ShowsListItems shows={shows} locale={locale} newestFirst previous={previous} more={more} />
    );
  };
}
