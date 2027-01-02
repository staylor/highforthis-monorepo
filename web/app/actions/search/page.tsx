import { gql } from 'graphql-tag';
import { css, type Handle, type RemixNode } from 'remix/component';

import type { SiteKey } from '#/lib/i18n.ts';
import { englishIn, FORMATS } from '#/lib/locales.ts';
import type { SearchQuery, SearchQueryVariables } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { aboutPlace, PlacePicture } from '#/ui/places/place.tsx';
import { videoPicture } from '#/ui/public/media.ts';
import {
  colorTransition,
  label,
  lineClamp,
  linkHover,
  pinkButton,
  quietButton,
  srOnly,
  text,
} from '#/ui/public/styles.ts';
import { SectionHeader } from '#/ui/section-header.tsx';
import { Headliner } from '#/ui/shows/headliner.tsx';
import { formatArtists, formatDay, formatShowLink } from '#/ui/shows/utils.ts';

// Every kind is in the query, each with its own page size: a kind the page isn't showing asks for
// the first 0, which answers how many there are for its tab and loads none of them.
export const searchQuery = gql`
  query Search(
    $after: String
    $artists: Int!
    $places: Int!
    $podcasts: Int!
    $posts: Int!
    $query: String!
    $shows: Int!
    $venues: Int!
    $videos: Int!
  ) {
    search(query: $query) {
      fuzzy
      artists(after: $after, first: $artists) {
        count
        edges {
          cursor
          node {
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
        }
        pageInfo {
          hasNextPage
        }
      }
      places: establishments(after: $after, first: $places) {
        count
        edges {
          cursor
          node {
            id
            emoji
            slug
            title
            type
            cuisine {
              id
              name
            }
            neighborhood {
              id
              name
            }
          }
        }
        pageInfo {
          hasNextPage
        }
      }
      podcasts(after: $after, first: $podcasts) {
        count
        edges {
          cursor
          node {
            id
            description
            title
          }
        }
        pageInfo {
          hasNextPage
        }
      }
      posts(after: $after, first: $posts) {
        count
        edges {
          cursor
          node {
            id
            slug
            summary
            title
          }
        }
        pageInfo {
          hasNextPage
        }
      }
      shows(after: $after, first: $shows) {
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
              city
              name
            }
          }
        }
        pageInfo {
          hasNextPage
        }
      }
      venues(after: $after, first: $venues) {
        count
        edges {
          cursor
          node {
            id
            city
            name
            slug
            state
          }
        }
        pageInfo {
          hasNextPage
        }
      }
      videos(after: $after, first: $videos) {
        count
        edges {
          cursor
          node {
            id
            posterPath
            slug
            title
            thumbnails {
              url
              width
            }
          }
        }
        pageInfo {
          hasNextPage
        }
      }
    }
  }
`;

type Results = SearchQuery['search'];

/** The kinds of result, as the address names them (?type=shows), in the order the page has them */
const KINDS = ['artists', 'venues', 'places', 'shows', 'videos', 'posts', 'podcasts'] as const;
export type Kind = (typeof KINDS)[number];

const KIND_LABELS = {
  artists: 'search.artists',
  venues: 'search.venues',
  places: 'search.places',
  shows: 'search.shows',
  videos: 'search.videos',
  posts: 'search.posts',
  podcasts: 'search.podcasts',
} satisfies Record<Kind, SiteKey>;

/** The longest search the box takes, which is as much of one as GraphQL reads */
const MAX_LENGTH = 100;
// Of each kind beside the others, and of one that has the page to itself
const PREVIEW = 6;
const PER_PAGE = 24;

/** What a search's address asks for. Anything it has wrong is left out. */
export function parseSearch(params: URLSearchParams) {
  const kind = KINDS.find((each) => each === params.get('type'));
  return {
    query: (params.get('q') ?? '').trim().slice(0, MAX_LENGTH).trim(),
    kind,
    // A cursor is a place in one kind's list, so it means nothing with them all
    after: (kind && params.get('after')) || undefined,
  };
}

type Search = ReturnType<typeof parseSearch>;

/** How many of each kind to ask GraphQL for: a few of them all, or a page of one and no others */
export function searchVariables({ query, kind, after }: Search): SearchQueryVariables {
  const first = (each: Kind) => (!kind ? PREVIEW : each === kind ? PER_PAGE : 0);
  return {
    query,
    after,
    artists: first('artists'),
    venues: first('venues'),
    places: first('places'),
    shows: first('shows'),
    videos: first('videos'),
    posts: first('posts'),
    podcasts: first('podcasts'),
  };
}

// --- One result

const result = css({
  display: 'flex',
  alignItems: 'center',
  gap: '0.875rem',
  // The row lights up past its words when it's hovered, and they stay in line with the heading
  marginInline: '-0.625rem',
  borderRadius: '0.75rem',
  padding: '0.625rem',
  ...colorTransition,
  '&:hover': { backgroundColor: 'light-dark(var(--neutral-100), var(--surface-dark-card))' },
});

const name = css({
  ...lineClamp(2),
  fontWeight: 600,
  lineHeight: 1.375,
  overflowWrap: 'anywhere',
  ...colorTransition,
  [linkHover]: { color: 'var(--pink-text)' },
});

const detailStyle = css({ ...lineClamp(2), ...text.sm, color: 'var(--muted)' });

const frame = css({
  flexShrink: 0,
  width: '5.5rem',
  aspectRatio: '16 / 9',
  borderRadius: '0.375rem',
  objectFit: 'cover',
  backgroundColor: 'var(--neutral-950)',
});

interface ResultProps {
  href: string;
  title: string;
  /** What tells it from others like it: where a venue is, or when and where a show was */
  detail?: string | null;
  picture?: RemixNode;
  /** The language its words are in, when it isn't the page's */
  lang?: string;
}

function Result(handle: Handle<ResultProps>) {
  return () => {
    const { href, title, detail, picture, lang } = handle.props;
    return (
      <li mix={css({ minWidth: 0 })}>
        <Link href={href} lang={lang} mix={result}>
          {picture}
          <span mix={css({ minWidth: 0 })}>
            <span mix={name}>{title}</span>
            {detail && <span mix={detailStyle}>{detail}</span>}
          </span>
        </Link>
      </li>
    );
  };
}

/** The results of one kind, in the order the search ranked them. */
function ResultList(handle: Handle<{ kind: Kind; results: Results }>) {
  const { t, locale, pages } = getApp(handle);
  const english = englishIn(locale);

  const rows = {
    artists: ({ artists }) =>
      artists.edges.map(({ node }) => (
        <Result
          href={pages.artist.href({ slug: node.slug })}
          title={node.name}
          picture={<Headliner show={{ artists: [node] }} />}
        />
      )),
    venues: ({ venues }) =>
      venues.edges.map(({ node }) => (
        <Result
          href={pages.venue.href({ slug: node.slug })}
          title={node.name}
          detail={[node.city, node.state].filter(Boolean).join(', ')}
          picture={<Headliner show={{ artists: [], venue: node }} />}
        />
      )),
    places: ({ places }) =>
      places.edges.map(({ node }) => (
        <Result
          // A place has no page of its own, so this is the places' page with only it
          href={pages.places.index.href(undefined, { searchParams: { place: node.slug } })}
          title={node.title}
          detail={aboutPlace(node, t)}
          picture={<PlacePicture emoji={node.emoji} />}
        />
      )),
    shows: ({ shows }) =>
      shows.edges.map(({ node }) => (
        <Result
          href={formatShowLink(node, locale)}
          title={formatArtists(node)}
          detail={[
            formatDay(node.schedule, locale),
            [node.venue.name, node.venue.city].filter(Boolean).join(', '),
          ].join(' · ')}
          picture={<Headliner show={node} />}
        />
      )),
    videos: ({ videos }) =>
      videos.edges.map(({ node }) => (
        <Result
          href={pages.video.href({ slug: node.slug })}
          title={node.title}
          picture={
            <img alt="" loading="lazy" mix={frame} {...videoPicture(node, false, '5.5rem')} />
          }
        />
      )),
    posts: ({ posts }) =>
      posts.edges.map(({ node }) => (
        <Result
          href={pages.post.href({ slug: node.slug })}
          title={node.title}
          detail={node.summary}
          lang={english}
        />
      )),
    podcasts: ({ podcasts }) =>
      podcasts.edges.map(({ node }) => (
        <Result
          href={pages.podcast.show.href({ id: node.id })}
          title={node.title}
          detail={node.description}
          lang={english}
        />
      )),
  } satisfies Record<Kind, (results: Results) => RemixNode>;

  return () => (
    <ul
      mix={css({
        display: 'grid',
        gap: '0.25rem 2rem',
        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 20rem), 1fr))',
      })}
    >
      {rows[handle.props.kind](handle.props.results)}
    </ul>
  );
}

// --- The page

const tab = css({
  ...label,
  display: 'inline-flex',
  gap: '0.375rem',
  border: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.1))',
  borderRadius: '9999px',
  padding: '0.375rem 0.75rem',
  ...colorTransition,
  '&:hover': { color: 'light-dark(var(--neutral-900), #fff)' },
  '&[aria-current="page"]': {
    borderColor: 'var(--pink)',
    color: 'var(--pink-text)',
    '@media (forced-colors: active)': { borderColor: 'Highlight' },
  },
});

const searchButton = css(pinkButton);
const moreButton = css(quietButton);

/** The search box: a plain GET form, so a search is an address to share, and needs no script. */
function SearchForm(handle: Handle<{ query: string }>) {
  const { t, pages } = getApp(handle);

  return () => {
    const { query } = handle.props;
    return (
      // Navigation keeps what's typed in a box it keeps. Keyed by the search, the box is a new
      // one for each, and says what the page is showing.
      <form
        role="search"
        action={pages.search.href()}
        data-rmx-key={query}
        mix={css({ display: 'flex', gap: '0.75rem', maxWidth: '40rem' })}
      >
        <input
          type="search"
          name="q"
          value={query}
          maxLength={MAX_LENGTH}
          aria-label={t('search.heading')}
          autocomplete="off"
          // A band's name is rarely a word that the keyboard knows
          autocorrect="off"
          spellcheck="false"
          // Whoever comes to the page without a search has come to type one
          autofocus={!query}
          mix={css({
            flexGrow: 1,
            minWidth: 0,
            borderRadius: '0.5rem',
            borderColor: 'light-dark(var(--field-border), rgb(255 255 255 / 0.4))',
            backgroundColor: 'light-dark(#fff, var(--surface-dark-elevated))',
            '&:focus': {
              borderColor: 'var(--pink)',
              boxShadow: '0 0 0 3px rgb(229 0 130 / 0.25)',
            },
          })}
        />
        <button type="submit" mix={searchButton}>
          {t('search.heading')}
        </button>
      </form>
    );
  };
}

export function SearchPage(handle: Handle<{ search: Search; results?: Results }>) {
  const { t, locale, pages } = getApp(handle);
  const numbers = new Intl.NumberFormat(FORMATS[locale]);

  return () => {
    const { search, results } = handle.props;
    const { query, kind } = search;
    const href = (type?: Kind, after?: string) =>
      pages.search.href(undefined, {
        searchParams: { q: query, ...(type && { type }), ...(after && { after }) },
      });

    const counts = KINDS.map((each) => ({ kind: each, count: results?.[each].count ?? 0 }));
    const total = counts.reduce((sum, { count }) => sum + count, 0);
    const found = counts.filter((each) => each.count > 0);
    const shown = found.filter((each) => !kind || each.kind === kind);
    const outcome =
      total === 0 ? 'search.nothing' : results?.fuzzy ? 'search.closest' : 'search.results';
    const last = kind && results?.[kind].pageInfo.hasNextPage && results[kind].edges.at(-1);

    return (
      <>
        <PageHeader
          display
          title={t('search.heading')}
          lede={results ? undefined : t('search.hint')}
          styles={{ marginBottom: '1.5rem' }}
        />
        <SearchForm query={query} />
        {/* Here before there's a search, as a screen reader says what's put in a status it knows */}
        <p
          role="status"
          mix={css({
            marginTop: '1.5rem',
            color: 'var(--muted)',
            overflowWrap: 'anywhere',
          })}
        >
          {results && t(outcome, { count: total, query })}
        </p>
        {total > 0 && (
          <nav
            aria-label={t('search.kinds')}
            mix={css({ marginTop: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' })}
          >
            <Tab
              href={href()}
              current={!kind}
              name={t('search.all')}
              count={numbers.format(total)}
            />
            {found.map((each) => (
              <Tab
                href={href(each.kind)}
                current={each.kind === kind}
                name={t(KIND_LABELS[each.kind])}
                count={numbers.format(each.count)}
              />
            ))}
          </nav>
        )}
        {results &&
          shown.map((each) => (
            <section mix={css({ marginTop: '2.5rem' })}>
              <SectionHeader
                label={t(KIND_LABELS[each.kind])}
                viewAllLink={!kind && each.count > PREVIEW ? href(each.kind) : undefined}
                // Each kind has one, and a list of a page's links has only their words
                viewAllText={
                  <>
                    {t('search.viewAll')}
                    <span mix={srOnly}>, {t(KIND_LABELS[each.kind])}</span>
                  </>
                }
              />
              <ResultList kind={each.kind} results={results} />
            </section>
          ))}
        {last && (
          <div mix={css({ marginTop: '2.5rem', display: 'flex', justifyContent: 'center' })}>
            <Link href={href(kind, last.cursor)} mix={moreButton}>
              {t('search.more')} →
            </Link>
          </div>
        )}
      </>
    );
  };
}

function Tab(handle: Handle<{ href: string; current: boolean; name: string; count: string }>) {
  return () => {
    const { href, current, name: kind, count } = handle.props;
    return (
      <a
        href={href}
        aria-current={current ? 'page' : undefined}
        data-rmx-prefetch="intent"
        mix={tab}
      >
        {kind} <span>{count}</span>
      </a>
    );
  };
}
