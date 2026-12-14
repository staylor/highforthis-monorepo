import { gql } from 'graphql-tag';
import { css, type Handle, type MixInput, type RemixNode } from 'remix/component';

import type { SiteTFunction } from '#/lib/i18n.ts';
import { DEFAULT_LOCALE, type Locale } from '#/lib/locales.ts';
import { pagesIn } from '#/routes.ts';
import type { Attended_ShowsFragment, ShowsGrid_ShowsFragment } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { colorTransition, label, md, sm, srOnly, text, textLink, xs } from '#/ui/public/styles.ts';
import { SectionHeader } from '#/ui/section-header.tsx';
import { trans } from '#/ui/trans.tsx';

import { Headliner } from './headliner.tsx';
import {
  cell,
  formatArtists,
  formatNumericDay,
  formatSchedule,
  formatShowLink,
  row,
} from './utils.ts';

export const showsGridFragment = gql`
  fragment ShowsGrid_shows on ShowConnection {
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
          appleMusic {
            id
            artwork {
              url
            }
          }
        }
        schedule {
          localDate
          localTime
        }
        venue {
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
`;

export const attendedFragment = gql`
  fragment Attended_shows on ShowConnection {
    count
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
          localTime
        }
        venue {
          id
          city
          name
          slug
          state
        }
      }
    }
    pageInfo {
      hasNextPage
    }
  }
`;

type ShowEdge = ShowsGrid_ShowsFragment['edges'][number];

/** The two ways shows are laid out: a table, or a list on the narrowest screens */
export type ShowsView = 'grid' | 'list';

/**
 * What the table's columns hold. The table doesn't draw them: they're what a screen reader says
 * for a cell, which is otherwise a date or a name without a word about which.
 */
export type ShowsHeadings = Record<'date' | 'show' | 'venue', string>;

export const showsHeadings = (t: SiteTFunction): ShowsHeadings => ({
  date: t('shows.columns.date'),
  show: t('shows.columns.show'),
  venue: t('shows.columns.venue'),
});

interface ListProps {
  shows: ShowsGrid_ShowsFragment;
  /** The page's language, for the shows' dates and the links to their pages */
  locale?: Locale;
  showMonths?: boolean;
  /** Most recent first, as the history goes, rather than soonest first */
  newestFirst?: boolean;
  /**
   * When the show before these was, for a page of the history that goes on from the one before
   * it, so it doesn't head a year or month again
   */
  previous?: string;
  /** What follows the shows: the history's lazy frame for its next page */
  more?: RemixNode;
  /** Without each show's venue: on the venue's own page, every show's is the same */
  hideVenue?: boolean;
  mix?: MixInput;
}

interface GridProps extends ListProps {
  headings: ShowsHeadings;
}

/** The years and months that have their heading already: the previous show's, if there is one */
function headed(previous?: string) {
  return {
    years: new Set(previous ? [Number(previous.slice(0, 4))] : []),
    months: new Set(previous ? [previous] : []),
  };
}

/** By date, and shows on the same date by their first artist */
const byDate =
  (newestFirst: boolean) =>
  ({ node: a }: ShowEdge, { node: b }: ShowEdge) => {
    const day = a.schedule.localDate.localeCompare(b.schedule.localDate);
    // PostgreSQL places a missing time last in ascending order.
    const first = a.schedule.localTime ?? '24';
    const second = b.schedule.localTime ?? '24';
    const time = first < second ? -1 : first > second ? 1 : 0;
    const order = day || time;
    if (order === 0) {
      const artistA = a.artists[0]?.name ?? '';
      const artistB = b.artists[0]?.name ?? '';
      if (artistA === artistB) {
        return 0;
      }
      return artistA < artistB ? -1 : 1;
    }
    return newestFirst ? -order : order;
  };

const table = css({ width: '100%', borderCollapse: 'collapse' });
const rowStyle = css(row);
const cellStyle = css(cell);
const dateCell = css({
  ...cell,
  color: 'var(--muted)',
  width: '4rem',
  fontVariantNumeric: 'tabular-nums',
  [md]: { width: '6rem' },
});
// The venue gets its own column from the sm breakpoint, and goes under the show below it. The
// column is always the same share of the width, so each page of the history's table lines up
// with the one before it.
const venueCell = css({
  ...cell,
  color: 'var(--muted)',
  display: 'none',
  textTransform: 'uppercase',
  [sm]: { display: 'table-cell', width: '40%' },
});
const venueBelow = css({
  display: 'block',
  ...text.xs,
  color: 'var(--muted)',
  [sm]: { display: 'none' },
});
// The main artist's picture, then the show and, on narrow screens, its venue under it
const showCell = css({ display: 'flex', alignItems: 'center', gap: '0.75rem' });
// A column's heading, for screen readers: its row takes no room
const columnHeading = css({ padding: 0 });
const venueHeading = css({ display: 'none', padding: 0, [sm]: { display: 'table-cell' } });

/** The row that names a table's columns, the last of which is hidden on narrow screens. */
function columnHeadings(names: string[], narrowHidesLast: boolean) {
  return (
    <thead>
      <tr>
        {names.map((name, index) => (
          <th
            scope="col"
            mix={narrowHidesLast && index === names.length - 1 ? venueHeading : columnHeading}
          >
            <span mix={srOnly}>{name}</span>
          </th>
        ))}
      </tr>
    </thead>
  );
}
// A row's show is its link in pink, and anything else it links to takes pink when hovered
const showLink = css(textLink);
const plainLink = css({
  ...colorTransition,
  '&:hover': { color: 'var(--pink-text)' },
});

/**
 * Shows as a table on wider screens and a list on the narrowest. Each layout has its own `more`,
 * and only the one on screen gets near enough to the viewport to load a lazy frame.
 */
export function Shows(
  handle: Handle<
    Omit<GridProps, 'mix' | 'more' | 'headings' | 'locale'> & {
      more?: (view: ShowsView) => RemixNode | undefined;
    }
  >
) {
  const { t, locale } = getApp(handle);

  return () => {
    const { shows, showMonths = true, newestFirst, previous, more, hideVenue } = handle.props;
    if (!shows?.edges?.length) {
      return null;
    }
    return (
      <>
        <ShowsGrid
          shows={shows}
          locale={locale}
          headings={showsHeadings(t)}
          showMonths={showMonths}
          newestFirst={newestFirst}
          previous={previous}
          more={more?.('grid')}
          hideVenue={hideVenue}
          mix={css({ display: 'none', [xs]: { display: 'block' } })}
        />
        <ShowsList
          shows={shows}
          locale={locale}
          newestFirst={newestFirst}
          previous={previous}
          more={more?.('list')}
          hideVenue={hideVenue}
          mix={css({ display: 'block', [xs]: { display: 'none' } })}
        />
      </>
    );
  };
}

// A month heads the shows under it: a gray band, with room above and below
const monthCell = css({ paddingBlock: '0.5rem', fontWeight: 'inherit', textAlign: 'start' });
const monthBand = css({
  ...cell,
  ...label,
  paddingBlock: '0.5rem',
  backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))',
});

/** A month's row. Its year is there for screen readers, as the dates under it leave it out. */
function monthHeader(name: string, year: number, columns: number) {
  return (
    <tr>
      <th scope="rowgroup" colSpan={columns} mix={monthCell}>
        <div mix={monthBand}>
          {name} <span mix={srOnly}>{year}</span>
        </div>
      </th>
    </tr>
  );
}

const yearStyles = {
  ...cell,
  paddingTop: 0,
  fontWeight: 700,
  textAlign: 'start',
  color: 'light-dark(var(--neutral-900), #fff)',
};
const yearCell = css(yearStyles);
// A year after the table's first stands clear of the shows before it
const laterYearCell = css({ ...yearStyles, paddingTop: '1.5rem' });

export function ShowsGrid(handle: Handle<GridProps>) {
  return () => {
    const { mix, more, ...shows } = handle.props;
    return (
      <div mix={mix}>
        <ShowsTable {...shows} />
        {more}
      </div>
    );
  };
}

/**
 * The table, which a page of the history adds after the page before it. A frame can't add rows to
 * that page's table instead: Remix parses a frame's HTML in a template, and the head that brings
 * the rows' styles takes the parser out of the table, so it drops the rows' tags.
 */
export function ShowsTable(handle: Handle<Omit<GridProps, 'mix' | 'more'>>) {
  return () => {
    const { shows, headings, showMonths = true, newestFirst = false, previous } = handle.props;
    const { hideVenue, locale = DEFAULT_LOCALE } = handle.props;
    const { years, months } = headed(previous);
    const sorted = [...shows.edges].sort(byDate(newestFirst));
    // The date, the show and, unless it's left out, the venue
    const names = [headings.date, headings.show, ...(hideVenue ? [] : [headings.venue])];
    const columns = names.length;

    // Each year or month and the shows under it are a group of rows, which the heading heads
    const groups: RemixNode[][] = [];
    let rows: RemixNode[] = [];
    let hasShows = false;
    const head = (heading: RemixNode) => {
      if (hasShows) {
        groups.push(rows);
        rows = [];
        hasShows = false;
      }
      rows.push(heading);
    };
    for (const { node } of sorted) {
      const d = formatSchedule(node.schedule, locale);
      const month = node.schedule.localDate.slice(0, 7);
      if (!years.has(d.year)) {
        const firstYear = years.size === 0;
        years.add(d.year);
        months.add(month);
        head(
          <tr>
            <th scope="rowgroup" colSpan={columns} mix={firstYear ? yearCell : laterYearCell}>
              {d.year}
            </th>
          </tr>
        );
        if (showMonths) {
          head(monthHeader(d.monthName, d.year, columns));
        }
      } else if (showMonths && !months.has(month)) {
        months.add(month);
        head(monthHeader(d.monthName, d.year, columns));
      }
      hasShows = true;
      rows.push(
        <tr key={node.id} mix={rowStyle}>
          <td mix={dateCell}>{d.formatted}</td>
          <td mix={cellStyle}>
            <div mix={showCell}>
              <Headliner show={node} size="sm" />
              <div>
                <Link mix={showLink} href={formatShowLink(node, locale)}>
                  {formatArtists(node)}
                </Link>
                {!hideVenue && <span mix={venueBelow}>{node.venue.name}</span>}
              </div>
            </div>
          </td>
          {!hideVenue && (
            <td mix={venueCell}>
              <Link mix={plainLink} href={pagesIn(locale).venue.href({ slug: node.venue.slug })}>
                {node.venue.name}
              </Link>
            </td>
          )}
        </tr>
      );
    }

    groups.push(rows);

    return (
      <table mix={table}>
        {columnHeadings(names, !hideVenue)}
        {groups.map((group) => (
          <tbody>{group}</tbody>
        ))}
      </table>
    );
  };
}

export function ShowsList(handle: Handle<ListProps>) {
  return () => {
    const { mix, ...items } = handle.props;
    return (
      <article mix={mix}>
        <ShowsListItems {...items} />
      </article>
    );
  };
}

// The main artist's picture beside the show's date, name and venue
const listRow = css({
  marginBottom: '0.5rem',
  display: 'flex',
  alignItems: 'center',
  gap: '0.75rem',
});

/** The list's shows, which a page of the history adds to the list it goes on from */
export function ShowsListItems(handle: Handle<Omit<ListProps, 'mix'>>) {
  return () => {
    const {
      shows,
      locale = DEFAULT_LOCALE,
      showMonths = true,
      newestFirst = false,
      previous,
      more,
      hideVenue,
    } = handle.props;
    const { years, months } = headed(previous);
    const sorted = [...shows.edges].sort(byDate(newestFirst));
    return (
      <>
        {sorted.map(({ node }) => {
          const d = formatSchedule(node.schedule, locale);
          const month = node.schedule.localDate.slice(0, 7);
          const showRow = (
            <div mix={listRow}>
              <Headliner show={node} />
              <p mix={css(text.sm)}>
                <strong mix={css({ fontVariantNumeric: 'tabular-nums' })}>{d.formatted}</strong>
                <br />
                <Link mix={showLink} href={formatShowLink(node, locale)}>
                  {formatArtists(node)}
                </Link>
                {!hideVenue && (
                  <>
                    <br />
                    <span mix={css({ color: 'var(--muted)' })}>{node.venue.name}</span>
                  </>
                )}
              </p>
            </div>
          );

          if (!years.has(d.year)) {
            years.add(d.year);
            months.add(month);
            return (
              <div key={node.id}>
                <p mix={css({ marginBottom: '0.25rem' })}>
                  <strong mix={css(text.lg)}>{d.year}</strong>
                </p>
                {showMonths && (
                  <p mix={css({ marginBottom: '0.25rem', ...label })}>{d.monthName}</p>
                )}
                {showRow}
              </div>
            );
          }
          if (showMonths && !months.has(month)) {
            months.add(month);
            return (
              <div key={node.id}>
                <p mix={css({ marginBlock: '0.75rem 0.25rem', ...label })}>{d.monthName}</p>
                {showRow}
              </div>
            );
          }
          return <div key={node.id}>{showRow}</div>;
        })}
        {more}
      </>
    );
  };
}

// How many shows, in the sentence that says whose they are
const counted = css({ fontWeight: 700, color: 'light-dark(var(--neutral-900), #fff)' });
const borderedRow = css({
  ...row,
  borderBottom: '1px solid var(--card-border)',
  '&:last-child': { borderBottom: 0 },
});

/** The shows we've been to by an artist or at a venue, under a link to the stats for all of them. */
export function Attended(
  handle: Handle<{
    shows: Attended_ShowsFragment;
    relation: 'artist' | 'venue';
  }>
) {
  const { t, locale, pages } = getApp(handle);

  return () => {
    const { shows, relation } = handle.props;
    if (!shows?.edges?.length) {
      return null;
    }
    return (
      <section mix={css({ marginTop: '3rem' })}>
        <SectionHeader
          label={t('shows.attended.label')}
          viewAllLink={pages.shows.stats.href({ entity: relation })}
          viewAllText={t('entity.stats.view')}
          note={trans(
            t,
            `shows.attended.${relation}`,
            { count: shows.count ?? shows.edges.length },
            { Bold: (children) => <span mix={counted}>{children}</span> }
          )}
        />
        <table mix={table}>
          {columnHeadings(
            relation === 'artist'
              ? [t('shows.columns.date'), t('shows.columns.venue'), t('shows.columns.location')]
              : [t('shows.columns.date'), t('shows.columns.show')],
            relation === 'artist'
          )}
          <tbody>
            {shows.edges.map(({ node }) => {
              const place = [node.venue.city, node.venue.state].filter(Boolean).join(', ');
              return (
                <tr key={node.id} mix={borderedRow}>
                  <td mix={dateCell}>{formatNumericDay(node.schedule, locale)}</td>
                  <td mix={cellStyle}>
                    <Link
                      mix={showLink}
                      href={
                        relation === 'artist'
                          ? pages.venue.href({ slug: node.venue.slug })
                          : formatShowLink(node, locale)
                      }
                    >
                      {relation === 'artist' ? node.venue.name : formatArtists(node)}
                    </Link>
                    {relation === 'artist' && <span mix={venueBelow}>{place}</span>}
                  </td>
                  {relation === 'artist' && <td mix={venueCell}>{place}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    );
  };
}
