import { css, type Handle } from 'remix/component';

import { addMonths, monthOf, monthParams, weeksOf } from '#/lib/month.ts';
import type { ShowsGrid_ShowsFragment } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import {
  colorTransition,
  label,
  lineClamp,
  md,
  merge,
  quietButton,
  text,
  textLink,
} from '#/ui/public/styles.ts';
import { ShowsNav } from '#/ui/shows/nav.tsx';
import { byDate, dayId, ShowsTable } from '#/ui/shows/shows.tsx';
import {
  firstDayOfWeek,
  formatArtists,
  formatMonth,
  formatMonthDay,
  formatSchedule,
  formatShowDay,
  formatShowLink,
  formatToday,
  formatWeekdays,
} from '#/ui/shows/utils.ts';

type ShowEdge = ShowsGrid_ShowsFragment['edges'][number];

/** The months the calendar has: from the one with the next show to the one with the last. */
export function calendarMonths(shows: readonly ShowEdge[], today: string) {
  const months = shows.map(({ node }) => monthOf(node.schedule.localDate)).toSorted();
  return { first: months[0] ?? monthOf(today), last: months.at(-1) ?? monthOf(today) };
}

// The month, and beside it the ones before and after
const monthBar = css({
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.75rem 1rem',
  marginBottom: '1rem',
});
const monthTitle = css({ ...text.xl, fontWeight: 900, textTransform: 'uppercase' });
const monthLinks = css({ display: 'flex', gap: '0.5rem' });
const monthLink = css(quietButton);

const grid = css({ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' });
const weekdayCell = css({
  ...label,
  padding: '0.5rem 0',
  textAlign: 'center',
  [md]: { paddingInline: '0.5rem', textAlign: 'start' },
});
const line = '1px solid var(--card-border)';
// A day's shows fit beside each other's days from the md breakpoint. Below it there's room for the
// day alone, marked when it has shows, which are in the list under the calendar.
const dayCell = {
  height: '3rem',
  border: line,
  padding: 0,
  textAlign: 'center',
  verticalAlign: 'middle',
  ...text.sm,
  fontVariantNumeric: 'tabular-nums',
  [md]: { height: '7rem', padding: '0.5rem', textAlign: 'start', verticalAlign: 'top' },
} as const;
const styles = {
  quiet: css(merge(dayCell, { color: 'var(--muted)' })),
  shows: css(merge(dayCell, { backgroundColor: 'var(--card)', fontWeight: 700 })),
};
const todayMark = css({
  display: 'inline-grid',
  placeItems: 'center',
  minWidth: '1.75rem',
  height: '1.75rem',
  borderRadius: '9999px',
  boxShadow: 'inset 0 0 0 2px var(--pink)',
  color: 'var(--pink-text)',
  fontWeight: 700,
});

const narrowOnly = { [md]: { display: 'none' } };
// The whole of the day's cell, to press
const dayLink = css(
  merge(
    {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '3rem',
      color: 'var(--pink-text)',
      ...colorTransition,
      '&:hover': { backgroundColor: 'light-dark(rgb(229 0 130 / 0.05), rgb(229 0 130 / 0.1))' },
    },
    narrowOnly
  )
);
const dot = css({
  width: '0.375rem',
  height: '0.375rem',
  borderRadius: '9999px',
  backgroundColor: 'currentColor',
});
const wideDay = css({ display: 'none', [md]: { display: 'inline' } });
const narrowDay = css(narrowOnly);
const dayShows = css({
  display: 'none',
  [md]: { display: 'grid', gap: '0.5rem', marginTop: '0.375rem' },
});
const showName = css({
  ...textLink,
  ...lineClamp(2),
  ...text.xs,
  fontWeight: 600,
  overflowWrap: 'anywhere',
});
const showVenue = css({
  ...lineClamp(1),
  ...text.xs,
  fontWeight: 400,
  color: 'var(--muted)',
  overflowWrap: 'anywhere',
});
const listUnder = css(merge({ marginTop: '2rem' }, narrowOnly));
const nothing = css({ marginBottom: '1rem', ...text.sm, color: 'var(--muted)' });

/**
 * The shows coming up, a month at a time, and this month from the week it is. On a wide screen each
 * is on its day. On a narrow one the days that have any lead to them in a list under the calendar,
 * which the wide one leaves out. A month's first and last weeks have the days, and the shows, that
 * they share with the months around it.
 */
export function CalendarPage(
  handle: Handle<{
    shows: readonly ShowEdge[];
    /** The month it's open at: 2030-06 */
    month: string;
    /** The day it is where the site's shows are */
    today: string;
  }>
) {
  const { t, locale, pages } = getApp(handle);

  return () => {
    const { shows, month, today } = handle.props;
    const { first, last } = calendarMonths(shows, today);
    const isEmpty = !shows.some(({ node }) => monthOf(node.schedule.localDate) === month);
    const weeks = weeksOf(month, firstDayOfWeek(locale), today);
    const shown = new Set(weeks.flat());
    const inWeeks = shows
      .filter(({ node }) => shown.has(node.schedule.localDate))
      .toSorted(byDate(false));
    const days = Map.groupBy(inWeeks, ({ node }) => node.schedule.localDate);

    // The first month is the calendar's own page
    const monthHref = (to: string) =>
      to === first ? pages.shows.calendar.href() : pages.shows.calendar.href(monthParams(to));
    const nameOf = (other: string) =>
      formatSchedule({ localDate: `${other}-01` }, locale).monthName;
    const previous = month > first ? addMonths(month, -1) : undefined;
    const next = month < last ? addMonths(month, 1) : undefined;

    const dayOf = (day: string) => {
      const on = days.get(day);
      const number = String(Number(day.slice(8)));
      const isToday = day === today;
      const current = isToday ? 'date' : undefined;
      const marked = isToday ? <span mix={todayMark}>{number}</span> : number;
      // Another month's day says which month's it is, where there's room
      const wide =
        !isToday && monthOf(day) !== month ? formatMonthDay({ localDate: day }, locale) : marked;
      if (!on) {
        return (
          <td mix={styles.quiet} aria-current={current}>
            {wide === marked ? (
              marked
            ) : (
              <>
                <span mix={narrowDay}>{marked}</span>
                <span mix={wideDay}>{wide}</span>
              </>
            )}
          </td>
        );
      }
      const date = formatShowDay({ localDate: day }, locale);
      return (
        <td mix={styles.shows} aria-current={current}>
          <a
            href={`#${dayId(day)}`}
            aria-label={t('shows.onDay', { date, count: on.length })}
            mix={dayLink}
          >
            {marked}
            <span mix={dot} />
          </a>
          <span mix={wideDay}>{wide}</span>
          <ul mix={dayShows}>
            {on.map(({ node }) => (
              <li>
                <Link mix={showName} href={formatShowLink(node, locale)}>
                  {formatArtists(node)}
                </Link>
                <span mix={showVenue}>{node.venue.name}</span>
              </li>
            ))}
          </ul>
        </td>
      );
    };

    return (
      <article>
        <PageHeader
          display
          eyebrow={t('shows.today', { date: formatToday(locale) })}
          title={t('shows.calendar')}
          nav={<ShowsNav />}
        />
        {shows.length === 0 ? (
          <p mix={nothing}>{t('shows.noRecommended')}</p>
        ) : (
          <>
            <div mix={monthBar}>
              <h2 id="month" mix={monthTitle}>
                {formatMonth({ localDate: `${month}-01` }, locale)}
              </h2>
              {(previous || next) && (
                <nav aria-label={t('shows.months')} mix={monthLinks}>
                  {previous && (
                    <a
                      href={monthHref(previous)}
                      rel="prev"
                      data-rmx-prefetch="intent"
                      mix={monthLink}
                    >
                      ← {nameOf(previous)}
                    </a>
                  )}
                  {next && (
                    <a href={monthHref(next)} rel="next" data-rmx-prefetch="intent" mix={monthLink}>
                      {nameOf(next)} →
                    </a>
                  )}
                </nav>
              )}
            </div>
            {isEmpty && <p mix={nothing}>{t('shows.monthEmpty')}</p>}
            <table aria-labelledby="month" mix={grid}>
              <thead>
                <tr>
                  {formatWeekdays(locale).map(({ short, long }) => (
                    <th scope="col" abbr={long} mix={weekdayCell}>
                      {short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <tr>{week.map(dayOf)}</tr>
                ))}
              </tbody>
            </table>
            {inWeeks.length > 0 && (
              <div mix={listUnder}>
                <ShowsTable
                  shows={{ edges: inWeeks, pageInfo: { hasNextPage: false } }}
                  t={t}
                  locale={locale}
                  showMonths={false}
                  previousYear={Number(month.slice(0, 4))}
                  linkedDays
                />
              </div>
            )}
          </>
        )}
      </article>
    );
  };
}
