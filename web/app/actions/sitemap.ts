import { gql } from 'graphql-tag';
import { html } from 'remix/html-template';

import type { GraphQLClient } from '#/lib/graphql.ts';
import { everyPage } from '#/lib/paging.ts';
import { routes } from '#/routes.ts';
import type {
  SitemapPostsQuery,
  SitemapSeenQuery,
  SitemapShowsQuery,
  SitemapVideosQuery,
} from '#/types/graphql.ts';

import { ALL_EPISODES } from './podcast/feed.ts';

// The sitemap: every page there is for a search engine to find, which it would otherwise have to
// reach by following links. Some pages have none to follow: a year's videos are behind a menu, and
// a show that links to its artist has a page of its own all the same.

/** As many records as GraphQL answers at a time. A list longer than that is asked for in pages. */
const PAGE_SIZE = 1000;

const postsQuery = gql`
  query SitemapPosts($after: String, $first: Int) {
    posts(after: $after, first: $first, status: PUBLISH) {
      edges {
        cursor
        node {
          id
          date
          slug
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
          publishedISO
          slug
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

// The artists and venues we've been to shows of, the years those shows were in, and the
// podcast's episodes: lists GraphQL answers whole
const seenQuery = gql`
  query SitemapSeen($episodes: Int) {
    artists: showStats(entity: ARTIST) {
      entity {
        ...Sitemap_entity
      }
    }
    attended: shows(attended: true, first: 1) {
      years
    }
    podcasts(first: $episodes) {
      edges {
        node {
          id
          date
        }
      }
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

/** The day of a time, in UTC, or nothing for no time or one that isn't a time. */
const day = (time?: number | string | null) => {
  const date = new Date(time ?? NaN);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString().slice(0, 10);
};

/**
 * Every page of the site's, a path for each: its sections, its posts, videos and episodes, the
 * shows coming up, and the artists and venues that have a show coming up or one we've been to.
 * An artist or a venue with neither has a page with only its name on it, which is left out. So
 * are the pages a search engine is asked not to keep: a list's later pages, and the admin.
 */
export async function sitemapEntries(gql: GraphQLClient): Promise<SitemapEntry[]> {
  const [posts, videos, shows, seen] = await Promise.all([
    everyPage(
      async (after) =>
        (await gql.query<SitemapPostsQuery>(postsQuery, { after, first: PAGE_SIZE })).posts
    ),
    everyPage(
      async (after) =>
        (await gql.query<SitemapVideosQuery>(videosQuery, { after, first: PAGE_SIZE })).videos
    ),
    everyPage(
      async (after) =>
        (await gql.query<SitemapShowsQuery>(showsQuery, { after, first: PAGE_SIZE })).shows
    ),
    gql.query<SitemapSeenQuery>(seenQuery, { episodes: ALL_EPISODES }),
  ]);

  const upcoming = (shows?.edges ?? []).map(({ node }) => node);
  // Each once, whether it's here for a show coming up, one we've been to, or both
  const slugs = (seenOnes: SitemapSeenQuery['artists'], playing: { slug: string }[]) =>
    [...new Set([...seenOnes.map(({ entity }) => entity.slug), ...playing.map(({ slug }) => slug)])]
      .filter(Boolean)
      .sort();
  const years = (list?: readonly number[] | null) => [...(list ?? [])].sort((a, b) => b - a);

  return [
    { path: routes.home.href() },
    { path: routes.shows.index.href() },
    { path: routes.shows.history.href() },
    ...years(seen.attended?.years).map((year) => ({
      path: routes.shows.history.href({ year: String(year) }),
    })),
    { path: routes.shows.stats.href({ entity: 'artist' }) },
    { path: routes.shows.stats.href({ entity: 'venue' }) },
    { path: routes.videos.href() },
    ...years(videos?.years).map((year) => ({ path: routes.videos.href({ year: String(year) }) })),
    { path: routes.posts.href() },
    { path: routes.podcast.index.href() },
    { path: routes.sphere.href() },
    ...(posts?.edges ?? []).map(({ node }) => ({
      path: routes.post.href({ slug: node.slug }),
      modified: day(node.date),
    })),
    ...(seen.podcasts?.edges ?? []).map(({ node }) => ({
      path: routes.podcast.show.href({ id: node.id }),
      modified: day(node.date),
    })),
    ...upcoming.map(({ id }) => ({ path: routes.shows.show.href({ id }) })),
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
      modified: day(node.publishedISO),
    })),
  ];
}

/** The sitemap as XML: each page's address on the site, and when it changed. */
export function sitemapTemplate(site: string, entries: SitemapEntry[]) {
  // html escapes every value in a template, which XML needs as much as HTML does
  const urls = entries.map(({ path, modified }) => {
    const changed = modified ? html`<lastmod>${modified}</lastmod>` : null;
    return String(html`<url><loc>${site}${path}</loc>${changed}</url>`);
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
