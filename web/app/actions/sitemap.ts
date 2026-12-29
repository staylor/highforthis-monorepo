import { gql } from 'graphql-tag';
import { html } from 'remix/html-template';

import type { GraphQLClient } from '#/lib/graphql.ts';
import { inLocale, LOCALES } from '#/lib/locales.ts';
import { everyPage } from '#/lib/paging.ts';
import { routes } from '#/routes.ts';
import type {
  SitemapAttendedQuery,
  SitemapPodcastsQuery,
  SitemapPostsQuery,
  SitemapSeenQuery,
  SitemapShowsQuery,
  SitemapVideosQuery,
} from '#/types/graphql.ts';
import { formatShowLink } from '#/ui/shows/utils.ts';

// The sitemap: every page there is for a search engine to find, which it would otherwise have to
// reach by following links. Some pages have none to follow: a year's videos are behind a menu, and
// a show that links to its artist has a page of its own all the same. Each page is there once in
// each language.

/** As many records as GraphQL answers at a time. A list longer than that is asked for in pages. */
const PAGE_SIZE = 1000;

const postsQuery = gql`
  query SitemapPosts($after: String, $first: Int) {
    posts(after: $after, first: $first, status: PUBLISH) {
      edges {
        cursor
        node {
          id
          slug
          updatedAt
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const videosQuery = gql`
  query SitemapVideos($after: String, $first: Int) {
    videos(after: $after, first: $first) {
      years
      edges {
        cursor
        node {
          id
          slug
          updatedAt
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

// The shows coming up. A show that's over keeps its page, which the history links to where the
// show has more to say than its artist's page does.
const showsQuery = gql`
  query SitemapShows($after: String, $first: Int) {
    shows(after: $after, first: $first, latest: true) {
      edges {
        cursor
        node {
          id
          artists {
            id
            slug
          }
          venue {
            id
            slug
          }
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

// The shows we've been to, with what decides whether one has a page to link to
const attendedQuery = gql`
  query SitemapAttended($after: String, $first: Int) {
    shows(after: $after, attended: true, first: $first) {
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
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const podcastsQuery = gql`
  query SitemapPodcasts($after: String, $first: Int) {
    podcasts(after: $after, first: $first) {
      edges {
        cursor
        node {
          id
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
`;

const entityFragment = gql`
  fragment Sitemap_entity on ShowEntity {
    ... on Artist {
      id
      slug
    }
    ... on Venue {
      id
      slug
    }
  }
`;

// The artists and venues we've seen and the years we attended shows
const seenQuery = gql`
  query SitemapSeen {
    artists: showStats(entity: ARTIST) {
      entity {
        ...Sitemap_entity
      }
    }
    attended: shows(attended: true, first: 1) {
      years
    }
    venues: showStats(entity: VENUE) {
      entity {
        ...Sitemap_entity
      }
    }
  }
  ${entityFragment}
`;

/** A page in the sitemap: its path, and the day it last changed where that's known. */
export interface SitemapEntry {
  path: string;
  /** As a date, YYYY-MM-DD */
  modified?: string;
}

/**
 * Every page of the site's, a path for each: its sections, its posts, videos and episodes, the
 * shows coming up, those we've been to that the history links to, and the artists and venues of both.
 * An artist or a venue with neither has a page with only its name on it, which is left out. So
 * are the pages a search engine is asked not to keep: a list's later pages, and the admin.
 */
export async function sitemapEntries(gql: GraphQLClient): Promise<SitemapEntry[]> {
  const query = <Data>(document: typeof postsQuery, after?: string) =>
    gql.query<Data>(document, { after, first: PAGE_SIZE });
  const [posts, videos, shows, attended, podcasts, seen] = await Promise.all([
    everyPage(async (after) => (await query<SitemapPostsQuery>(postsQuery, after)).posts),
    everyPage(async (after) => (await query<SitemapVideosQuery>(videosQuery, after)).videos),
    everyPage(async (after) => (await query<SitemapShowsQuery>(showsQuery, after)).shows),
    everyPage(async (after) => (await query<SitemapAttendedQuery>(attendedQuery, after)).shows),
    everyPage(async (after) => (await query<SitemapPodcastsQuery>(podcastsQuery, after)).podcasts),
    gql.query<SitemapSeenQuery>(seenQuery),
  ]);

  const upcoming = (shows?.edges ?? []).map(({ node }) => node);
  // One that's over and is only its artist's is on the artist's page, and nothing links to its own
  const showPages = new Set([
    ...upcoming.map(({ id }) => routes.shows.show.href({ id })),
    ...(attended?.edges ?? [])
      .filter(({ node }) => formatShowLink(node) === routes.shows.show.href({ id: node.id }))
      .map(({ node }) => routes.shows.show.href({ id: node.id })),
  ]);
  // Each once, whether it's here for a show coming up, one we've been to, or both
  const slugs = (seenOnes: SitemapSeenQuery['artists'], playing: { slug: string }[]) =>
    [...new Set([...seenOnes.map(({ entity }) => entity.slug), ...playing.map(({ slug }) => slug)])]
      .filter(Boolean)
      .sort();
  const years = (list?: readonly number[] | null) => (list ?? []).toSorted((a, b) => b - a);

  return [
    { path: routes.home.href() },
    { path: routes.shows.index.href() },
    { path: routes.shows.calendar.href() },
    { path: routes.shows.map.href() },
    { path: routes.shows.history.href() },
    ...years(seen.attended?.years).map((year) => ({
      path: routes.shows.history.href({ year: String(year) }),
    })),
    { path: routes.shows.stats.href({ entity: 'artist' }) },
    { path: routes.shows.stats.href({ entity: 'venue' }) },
    { path: routes.places.index.href() },
    { path: routes.places.eats.href() },
    { path: routes.places.drinks.href() },
    { path: routes.videos.href() },
    ...years(videos?.years).map((year) => ({ path: routes.videos.href({ year: String(year) }) })),
    { path: routes.posts.href() },
    { path: routes.podcast.index.href() },
    ...(posts?.edges ?? []).map(({ node }) => ({
      path: routes.post.href({ slug: node.slug }),
      modified:
        typeof node.updatedAt === 'number'
          ? new Date(node.updatedAt).toISOString().slice(0, 10)
          : undefined,
    })),
    ...(podcasts?.edges ?? []).map(({ node }) => ({
      path: routes.podcast.show.href({ id: node.id }),
    })),
    ...[...showPages].map((path) => ({ path })),
    ...slugs(
      seen.artists,
      upcoming.flatMap(({ artists }) => artists)
    ).map((slug) => ({ path: routes.artist.href({ slug }) })),
    ...slugs(
      seen.venues,
      upcoming.map(({ venue }) => venue)
    ).map((slug) => ({ path: routes.venue.href({ slug }) })),
    ...(videos?.edges ?? []).map(({ node }) => ({
      path: routes.video.href({ slug: node.slug }),
      modified: new Date(node.updatedAt).toISOString().slice(0, 10),
    })),
  ];
}

/** The sitemap as XML: each page's address on the site in each language, and when it changed. */
export function sitemapTemplate(site: string, entries: SitemapEntry[]) {
  // html escapes every value in a template, which XML needs as much as HTML does
  const urls = entries.flatMap(({ path, modified }) => {
    const changed = modified ? html`<lastmod>${modified}</lastmod>` : null;
    return LOCALES.map((locale) =>
      String(html`<url><loc>${site}${inLocale(path, locale)}</loc>${changed}</url>`)
    );
  });
  // A line for each page, joined here: the formatter reads a template as HTML, where a line
  // break is as good as a space
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

/**
 * What a crawler may fetch, and where the sitemap is. The admin and the API have nothing for a
 * search result. The sign-in page isn't listed: it says for itself that it's not to be kept, which
 * a crawler kept away from it wouldn't read.
 */
export const robotsTemplate = (site: string) =>
  [
    'User-agent: *',
    `Disallow: ${routes.admin.dashboard.href()}`,
    'Disallow: /graphql',
    '',
    `Sitemap: ${site}${routes.sitemap.href()}`,
    '',
  ].join('\n');
