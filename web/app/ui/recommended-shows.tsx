import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import { monthOf } from '#/lib/month.ts';
import type { RecommendedShows_ShowsFragment } from '#/types/graphql.ts';

import { getApp } from './app-context.tsx';
import { Link } from './link.tsx';
import { card, colorTransition, label, lg, linkHover, merge, sm, text } from './public/styles.ts';
import { SectionHeader } from './section-header.tsx';
import { Headliner } from './shows/headliner.tsx';
import { formatArtists, formatMonth, formatShowLink, formatSchedule } from './shows/utils.ts';

export const recommendedShowsFragment = gql`
  fragment RecommendedShows_shows on ShowConnection {
    edges {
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
        }
        venue {
          id
          name
        }
      }
    }
  }
`;

const monthHeading = css({ marginBottom: '0.75rem', ...label });

// Each month's shows fill columns top to bottom, with the row counts set per month
const monthGrid = css({
  display: 'grid',
  gap: '0.75rem',
  [sm]: {
    gridAutoFlow: 'column',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gridTemplateRows: 'var(--rows-sm)',
  },
  [lg]: {
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gridTemplateRows: 'var(--rows-lg)',
  },
});

const showCard = css(
  merge(card, {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '1rem',
    borderRadius: '0.75rem',
    padding: '1rem',
  })
);

/** The home page's recommended shows, by month. */
export function RecommendedShows(handle: Handle<{ shows: RecommendedShows_ShowsFragment }>) {
  const { t, locale, pages } = getApp(handle);

  return () => {
    const { shows } = handle.props;
    const months = Map.groupBy(shows.edges, ({ node }) => monthOf(node.schedule.localDate));

    return (
      <section>
        <SectionHeader
          label={t('shows.recommended')}
          viewAllLink={pages.shows.index.href()}
          viewAllText={t('shows.all')}
        />
        {shows.edges.length === 0 && (
          <p mix={css({ ...text.sm, color: 'var(--muted)' })}>{t('shows.noRecommended')}</p>
        )}
        <div mix={css({ display: 'flex', flexDirection: 'column', gap: '2rem' })}>
          {Array.from(months.values(), (month) => (
            <div>
              <h3 mix={monthHeading}>{formatMonth(month[0].node.schedule, locale)}</h3>
              <div
                mix={monthGrid}
                style={{
                  '--rows-sm': `repeat(${Math.ceil(month.length / 2)}, auto)`,
                  '--rows-lg': `repeat(${Math.ceil(month.length / 3)}, auto)`,
                }}
              >
                {month.map(({ node }) => {
                  const date = formatSchedule(node.schedule, locale);
                  return (
                    <Link href={formatShowLink(node, locale)} mix={showCard}>
                      {/* As wide as the widest day, so the pictures and names line up */}
                      <div mix={css({ flexShrink: 0, minWidth: '2.25rem', textAlign: 'center' })}>
                        <div
                          mix={css({
                            fontSize: '1.5rem',
                            lineHeight: 1,
                            fontWeight: 700,
                            color: 'var(--pink-text)',
                          })}
                        >
                          {String(date.day).padStart(2, '0')}
                        </div>
                        <div mix={css({ ...label, fontWeight: 500 })}>{date.weekday}</div>
                      </div>
                      <Headliner show={node} />
                      <div mix={css({ minWidth: 0, flex: '1 1 0%' })}>
                        <div
                          mix={css({
                            fontSize: '1rem',
                            lineHeight: 1.375,
                            fontWeight: 600,
                            ...colorTransition,
                            [linkHover]: { color: 'var(--pink-text)' },
                          })}
                        >
                          {formatArtists(node)}
                        </div>
                        <div
                          mix={css({
                            marginTop: '0.25rem',
                            ...text.sm,
                            color: 'var(--muted)',
                          })}
                        >
                          {node.venue.name}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  };
}
