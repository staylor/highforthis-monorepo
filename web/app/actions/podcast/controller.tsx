import { gql } from 'graphql-tag';
import { css } from 'remix/component';
import { createController } from 'remix/router';

import {
  loadRootData,
  prefetchRootData,
  renderNotFound,
  renderPage,
  type RootData,
  siteName,
  siteUrl,
} from '#/actions/render-page.tsx';
import { englishIn } from '#/lib/locales.ts';
import { ogCardImage, type SharedImage } from '#/lib/shared-images.ts';
import { breadcrumbs, podcastEpisode, podcastSeries } from '#/lib/structured-data.ts';
import { summarize } from '#/lib/summary.ts';
import { routes } from '#/routes.ts';
import type { PodcastQuery, PodcastsQuery } from '#/types/graphql.ts';
import { lines } from '#/ui/lines.tsx';
import { Link } from '#/ui/link.tsx';
import { Podcast } from '#/ui/podcast.tsx';
import { uploadUrl } from '#/ui/public/media.ts';
import { card, cardSummary, cardTitle, merge, text } from '#/ui/public/styles.ts';

import { ALL_EPISODES } from './feed.ts';

const podcastsQuery = gql`
  query Podcasts($first: Int) {
    podcasts(first: $first) {
      edges {
        node {
          id
          description
          title
        }
      }
    }
  }
`;

const podcastQuery = gql`
  query Podcast($id: String!) {
    podcast(id: $id) {
      id
      date
      description
      title
      audio {
        id
        destination
        duration
        fileName
      }
    }
  }
`;

/** The podcast's picture, which its episodes share: the file as it was uploaded. */
function podcastImage({ podcastSettings }: RootData, site: string): SharedImage | undefined {
  const image = podcastSettings?.image;
  return image
    ? {
        url: uploadUrl(image.destination, image.fileName, site),
        alt: podcastSettings.title ?? undefined,
      }
    : undefined;
}

// A card, as the home page's posts are
const episodeLink = css(
  merge(card, {
    display: 'block',
    borderRadius: '0.75rem',
    padding: '1.25rem',
  })
);

export default createController(routes.podcast, {
  middleware: [prefetchRootData()],
  actions: {
    async index(context) {
      const [{ podcasts }, root] = await Promise.all([
        // Every episode: the page has no next page to reach older ones on
        context.gql.query<PodcastsQuery>(podcastsQuery, { first: ALL_EPISODES }),
        loadRootData(context),
      ]);
      const { podcastSettings } = root;
      const { t } = context;
      const site = siteUrl(context, root);
      const image = podcastImage(root, site);
      // Named for the podcast, unless it has the site's name, which every title ends with
      const named = podcastSettings?.title && podcastSettings.title !== siteName(context, root);
      const title = named ? t('podcast.title', { title: podcastSettings.title }) : t('nav.podcast');
      const episodes = podcasts?.edges ?? [];
      // The podcast's own name, and how many episodes there are
      const eyebrow = [podcastSettings?.title, t('podcast.episodes', { count: episodes.length })]
        .filter(Boolean)
        .join(' · ');
      return renderPage(
        context,
        <Podcast
          display
          eyebrow={eyebrow}
          title={t('nav.podcast')}
          description={podcastSettings?.description ?? ''}
        >
          <div mix={css({ display: 'grid', gap: '0.75rem' })}>
            {episodes.map(({ node }) => (
              <Link
                href={context.pages.podcast.show.href({ id: node.id })}
                lang={englishIn(context.locale)}
                mix={episodeLink}
              >
                <h2 mix={css({ ...cardTitle, ...text.lg })}>{node.title}</h2>
                {node.description && <p mix={css(cardSummary(3))}>{lines(node.description)}</p>}
              </Link>
            ))}
          </div>
        </Podcast>,
        {
          title,
          description: podcastSettings?.description,
          image: image ?? ogCardImage(site, context.locale, 'podcast', title),
          data: podcastSettings?.title
            ? [podcastSeries(site, context.pages, podcastSettings, image?.url)]
            : undefined,
        }
      );
    },

    async show(context) {
      const [{ podcast }, root] = await Promise.all([
        context.gql.query<PodcastQuery>(podcastQuery, {
          id: context.params.id,
        }),
        loadRootData(context),
      ]);
      if (!podcast) {
        return renderNotFound(context);
      }
      const { audio } = podcast;
      const site = siteUrl(context, root);
      const image = podcastImage(root, site);
      return renderPage(
        context,
        <Podcast
          eyebrow={context.t('nav.podcast')}
          back={context.pages.podcast.index.href()}
          title={podcast.title}
          description={podcast.description}
        >
          {audio && (
            <figure mix={css({ '& audio': { width: '100%' } })}>
              <audio src={uploadUrl(audio.destination, audio.fileName)} controls preload="none" />
            </figure>
          )}
        </Podcast>,
        {
          title: podcast.title,
          description: podcast.description,
          image,
          type: 'article',
          data: [
            podcastEpisode(site, context.pages, podcast, {
              description: summarize(podcast.description),
              audioUrl: audio ? uploadUrl(audio.destination, audio.fileName, site) : undefined,
              series: root.podcastSettings,
            }),
            breadcrumbs(site, [
              { name: context.t('nav.podcast'), path: context.pages.podcast.index.href() },
              { name: podcast.title, path: context.pages.podcast.show.href({ id: podcast.id }) },
            ]),
          ],
        }
      );
    },
  },
});
