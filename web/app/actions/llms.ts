import { gql } from 'graphql-tag';

import { inLocale, LANGUAGE_NAMES, LOCALES } from '#/lib/locales.ts';
import { summarize } from '#/lib/summary.ts';
import { routes } from '#/routes.ts';
import type { LlmsSummaryQuery } from '#/types/graphql.ts';
import { formatArtists } from '#/ui/shows/utils.ts';

import type { RootData } from './render-page.tsx';

export const llmsQuery = gql`
  query LlmsSummary {
    posts(first: 10, status: PUBLISH) {
      edges {
        node {
          id
          slug
          summary
          title
        }
      }
    }
    shows(first: 15, latest: true) {
      edges {
        node {
          id
          title
          artists {
            id
            name
            slug
          }
          schedule {
            localDate
          }
          venue {
            id
            city
            name
            state
          }
        }
      }
    }
  }
`;

/** Escapes Markdown link-text brackets and flattens line breaks onto a single line. */
const inlineText = (value: string) =>
  value
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([[\]])/g, '\\$1');

/**
 * A Markdown summary of the site for language models and agentic browsers (https://llmstxt.org/):
 * what the site covers, its sections and languages, upcoming shows, recent posts, and feeds.
 */
export function llmsTemplate(
  site: string,
  root: RootData,
  summary?: LlmsSummaryQuery | null
): string {
  const title = inlineText(root.siteSettings?.siteTitle || 'High for This');
  const tagline = inlineText(root.siteSettings?.tagline || 'Music as it happens.');
  const podcastFeed = root.podcastSettings?.feedLink || `${site}${routes.podcastFeed.href()}`;

  const lines = [
    `# ${title}`,
    '',
    `> ${tagline}`,
    '',
    'Live music in New York City: recommended upcoming concerts, attended show history and statistics, live concert videos, album and year-end posts, and podcast episodes.',
    '',
    '## Sections',
    '',
    `- [Home](${site}${routes.home.href()}): Recommended upcoming shows, latest live videos, and recent posts`,
    `- [Recommended Shows](${site}${routes.shows.index.href()}): Upcoming concerts in New York City`,
    `- [Show Calendar](${site}${routes.shows.calendar.href()}): The same concerts, a month at a time`,
    `- [Show Map](${site}${routes.shows.map.href()}): The venues they're at, by area`,
    `- [Show History](${site}${routes.shows.history.href()}): Every show attended, newest first`,
    `- [Artist Stats](${site}${routes.shows.stats.href({ entity: 'artist' })}): Artists ranked by shows attended`,
    `- [Venue Stats](${site}${routes.shows.stats.href({ entity: 'venue' })}): Venues ranked by shows attended`,
    `- [Videos](${site}${routes.videos.href()}): Live concert videos`,
    `- [Posts](${site}${routes.posts.href()}): Music essays, album notes, and year-end lists`,
    `- [Podcast](${site}${routes.podcast.index.href()}): ${inlineText(root.podcastSettings?.description || 'Podcast episodes')}`,
    '',
    '## Languages',
    '',
    ...LOCALES.map(
      (locale) => `- [${LANGUAGE_NAMES[locale]}](${site}${inLocale(routes.home.href(), locale)})`
    ),
  ];

  const upcoming = summary?.shows?.edges ?? [];
  if (upcoming.length > 0) {
    lines.push('', '## Upcoming Shows', '');
    for (const { node } of upcoming) {
      // A single-artist untitled show lives on the artist's page, matching the home and calendar lists
      const singleArtist = !node.title && node.artists.length === 1 ? node.artists[0] : null;
      const href = singleArtist
        ? routes.artist.href({ slug: singleArtist.slug })
        : routes.shows.show.href({ id: node.id });
      const billed = formatArtists(node) || node.venue.name;
      const label =
        billed === node.venue.name ? node.venue.name : `${billed} at ${node.venue.name}`;
      const place = [node.venue.city, node.venue.state].filter(Boolean).join(', ');
      const when = [node.schedule.localDate, place].filter(Boolean).join(', ');
      lines.push(`- [${inlineText(label)}](${site}${href}): ${inlineText(when)}`);
    }
  }

  const recentPosts = summary?.posts?.edges ?? [];
  if (recentPosts.length > 0) {
    lines.push('', '## Recent Posts', '');
    for (const { node } of recentPosts) {
      const href = `${site}${routes.post.href({ slug: node.slug })}`;
      const excerpt = summarize(node.summary);
      lines.push(
        excerpt
          ? `- [${inlineText(node.title)}](${href}): ${inlineText(excerpt)}`
          : `- [${inlineText(node.title)}](${href})`
      );
    }
  }

  lines.push(
    '',
    '## Feeds',
    '',
    `- [Podcast RSS Feed](${podcastFeed})`,
    `- [XML Sitemap](${site}${routes.sitemap.href()})`,
    ''
  );

  return lines.join('\n');
}
