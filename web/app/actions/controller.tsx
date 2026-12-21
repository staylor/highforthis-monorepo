import { createRedirectResponse } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { assets } from '#/assets.ts';
import { areasOf, pointOf } from '#/lib/areas.ts';
import type { Variables } from '#/lib/graphql.ts';
import { DEFAULT_LOCALE } from '#/lib/locales.ts';
import { logger } from '#/lib/logger.ts';
import { everyPage } from '#/lib/paging.ts';
import { artworkImage, ogCardImage, uploadImage, videoImage } from '#/lib/shared-images.ts';
import {
  blogPosting,
  breadcrumbs,
  musicGroup,
  musicVenue,
  organization,
  videoObject,
  website,
} from '#/lib/structured-data.ts';
import { summarize } from '#/lib/summary.ts';
import { isYear } from '#/lib/year.ts';
import { routes } from '#/routes.ts';
import type {
  ArtistQuery,
  HomeQuery,
  LlmsSummaryQuery,
  PodcastFeedQuery,
  PostQuery,
  PostsQuery,
  SearchQuery,
  VenueMapQuery,
  VenueQuery,
  VideoQuery,
  VideosQuery,
} from '#/types/graphql.ts';
import { postsHeroTarget } from '#/ui/post-artwork.tsx';
import { postExcerpt, postMediaHints, postPicture } from '#/ui/post-content.tsx';
import {
  artistArtworkPicture,
  artworkUrl,
  cropFor,
  isUpright,
  uploadImageUrl,
  videoPageSizes,
  videoPicture,
  videoTileSizes,
} from '#/ui/public/media.ts';
import { formatArtists, formatDay } from '#/ui/shows/utils.ts';
import { VIDEOS_PER_PAGE } from '#/ui/videos.tsx';

import { HeadHints } from './document-parts.tsx';
import { ArtistPage, artistQuery, VenuePage, venueQuery } from './entities/page.tsx';
import { HomePage, homeQuery } from './home/page.tsx';
import {
  imageCacheControl,
  ImageTooLarge,
  parseImagePath,
  renderOptimizedImage,
  warmOptimizedImage,
} from './image.ts';
import { llmsQuery, llmsTemplate } from './llms.ts';
import { parseOgParams, renderOgCard } from './og.ts';
import { ALL_EPISODES, feedQuery, feedTemplate } from './podcast/feed.ts';
import { PostPage, postQuery, PostsPage, postsQuery } from './posts/page.tsx';
import {
  loadRootData,
  prefetchRootData,
  renderNotFound,
  renderPage,
  siteName,
  siteUrl,
} from './render-page.tsx';
import { parseSearch, SearchPage, searchQuery, searchVariables } from './search/page.tsx';
import {
  keptShowsMap,
  parseShowsMapSize,
  rememberShowsMap,
  renderShowsMapImage,
  requestedShowsMapHash,
} from './shows-map.ts';
import { withEveryShow } from './shows/lists.ts';
import { showsMapPins, venuesWithShows } from './shows/map.tsx';
import { robotsTemplate, sitemapEntries, sitemapTemplate } from './sitemap.ts';
import {
  forgetVenuePlace,
  keptVenueMap,
  namesVenueMap,
  parseVenueMapTheme,
  readerMapTheme,
  rememberVenuePlace,
  renderVenueMapImage,
  venueMapQuery,
  venueMapUrl,
  warmVenueMap,
} from './venue-map.ts';
import { VideoPage, VideosPage, videoQuery, videosQuery } from './videos/page.tsx';
import { androidAssetLinks, appleAppSiteAssociation } from './well-known.ts';

// Pages that run their own query start the App query first, so the two run together. The rest
// of this controller's actions (assets, health, feeds) don't render a page, so they skip it.
const prefetch = [prefetchRootData()];

// Cache crawler responses only when their links use the configured site URL.
const crawlerCacheControl = (root: { siteSettings?: { siteUrl?: string | null } | null }) =>
  root.siteSettings?.siteUrl ? 'public, max-age=3600' : 'no-store';

/** Rotates post collage selection daily so browser, CDN, and server caches stay warm across visits. */
const dailyArtworkSeed = () => new Date().toISOString().slice(0, 10);

export default createController(routes, {
  actions: {
    async assets(context) {
      return (await assets.fetch(context.request)) ?? new Response('Not Found', { status: 404 });
    },

    health() {
      return Response.json({ status: 'ok' });
    },

    manifest(context) {
      const name = context.t('title');
      const startUrl = context.pages.home.href();
      return new Response(
        JSON.stringify({
          name,
          short_name: name,
          description: context.t('description'),
          lang: context.locale,
          id: startUrl,
          start_url: startUrl,
          scope: '/',
          display: 'standalone',
          background_color: '#fafafa',
          theme_color: '#fafafa',
          icons: [
            {
              src: '/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: '/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        }),
        {
          headers: {
            'Cache-Control': 'public, max-age=3600',
            'Content-Type': 'application/manifest+json; charset=utf-8',
          },
        }
      );
    },

    home: {
      middleware: prefetch,
      async handler(context) {
        const [data, root] = await Promise.all([
          context.gql.query<HomeQuery>(homeQuery, { first: VIDEOS_PER_PAGE }),
          loadRootData(context),
        ]);
        const site = siteUrl(context, root);
        const name = siteName(context, root);
        const description = context.t('description');
        const showArtwork = data.shows?.edges
          .map(({ node }) => node.artists[0]?.appleMusic?.artwork?.url)
          .find(Boolean);
        const videoEdges = data.videos?.edges ?? [];
        const videosAboveFold = (data.shows?.edges.length ?? 0) < 4 && videoEdges.length > 0;
        const posters = videoEdges.some(({ node }) => isUpright(node.aspectRatio));
        const videoPreload = videosAboveFold
          ? videoPicture(
              videoEdges[0].node.thumbnails,
              false,
              videoTileSizes(videoEdges[0].node.aspectRatio, posters)
            )
          : undefined;
        warmOptimizedImage(videoPreload?.src);
        return renderPage(context, <HomePage data={data} artworkSeed={dailyArtworkSeed()} />, {
          description,
          head: (
            <HeadHints
              origins={[showArtwork ? artworkUrl(showArtwork, 96) : undefined]}
              preload={videoPreload}
            />
          ),
          data: [
            website(site, {
              name,
              description,
              language:
                context.locale === DEFAULT_LOCALE ? root.siteSettings?.language : context.locale,
            }),
            organization(site, name),
          ],
        });
      },
    },

    posts: {
      middleware: prefetch,
      async handler(context) {
        // Every post: the page has no next page to reach older ones on
        const posts = await everyPage(
          async (after) =>
            (await context.gql.query<PostsQuery>(postsQuery, { after, first: 50 })).posts
        );
        const title = context.t('posts.heading');
        if (!posts) {
          return renderPage(context, null, { title, noindex: true });
        }
        const root = await loadRootData(context);
        const site = siteUrl(context, root);
        const artworkSeed = dailyArtworkSeed();
        const hero = postsHeroTarget(posts.edges, artworkSeed);
        for (const src of hero.srcs) warmOptimizedImage(src);
        return renderPage(context, <PostsPage posts={posts} artworkSeed={artworkSeed} />, {
          title,
          description: context.t('posts.description'),
          image: ogCardImage(site, context.locale, 'posts', title),
          head: <HeadHints origins={hero.origins} preloads={hero.srcs.map((src) => ({ src }))} />,
        });
      },
    },

    post: {
      middleware: prefetch,
      async handler(context) {
        const { post } = await context.gql.query<PostQuery>(postQuery, {
          slug: context.params.slug,
        });
        if (!post) {
          return renderNotFound(context);
        }
        const root = await loadRootData(context);
        const site = siteUrl(context, root);
        // Its summary, or what its body says. The picture it features, or its first.
        const description = post.summary || postExcerpt(post.editorState);
        const image =
          uploadImage(post.featuredMedia?.[0], post.title, site) ??
          postPicture(post.editorState, site);
        const hints = postMediaHints(post.editorState);
        warmOptimizedImage(hints.preload?.src);
        return renderPage(context, <PostPage post={post} />, {
          title: post.title,
          description,
          image,
          head: <HeadHints origins={hints.origins} preload={hints.preload} />,
          type: 'article',
          data: [
            blogPosting(site, context.pages, post, {
              description: summarize(description),
              image: image?.url,
            }),
            organization(site, siteName(context, root)),
            breadcrumbs(site, [
              { name: context.t('posts.heading'), path: context.pages.posts.href() },
              { name: post.title, path: context.pages.post.href({ slug: post.slug }) },
            ]),
          ],
        });
      },
    },

    artist: {
      middleware: prefetch,
      async handler(context) {
        const { slug } = context.params;
        const data = await context.gql.query<ArtistQuery>(artistQuery, { first: 100, slug });
        if (!data.artist) {
          return renderNotFound(context);
        }
        // The page lists every show, with no next page, so it loads the rest of a long list
        const [every, root] = await Promise.all([
          withEveryShow(context.gql, data, { artist: { slug } }),
          loadRootData(context),
        ]);
        const { artist } = data;
        const { name } = artist;
        // Their next show, which is the first coming up, and how often we've seen them
        const next = every.shows?.edges[0]?.node;
        const seen = every.attended?.count ?? every.attended?.edges.length ?? 0;
        const description = [
          next &&
            context.t('artists.description.next', {
              name,
              venue: next.venue.name,
              date: formatDay(next.schedule, context.locale),
            }),
          seen > 0 && context.t('artists.description.seen', { name, count: seen }),
        ];
        const site = siteUrl(context, root);
        const image = artworkImage(artist.appleMusic?.artwork, name);
        const preload = artist.appleMusic?.artwork?.url
          ? artistArtworkPicture(artist.appleMusic.artwork.url)
          : undefined;
        warmOptimizedImage(preload?.src);
        if (artist.appleMusic?.artwork?.url) {
          warmOptimizedImage(artworkUrl(artist.appleMusic.artwork.url, 525));
        }
        return renderPage(context, <ArtistPage data={every} />, {
          title: name,
          description: description.filter(Boolean).join(' '),
          image,
          head: preload ? <HeadHints preload={preload} /> : undefined,
          data: [
            musicGroup(site, context.pages, artist, image?.url),
            breadcrumbs(site, [
              { name: context.t('shows.heading'), path: context.pages.shows.index.href() },
              { name, path: context.pages.artist.href({ slug: artist.slug }) },
            ]),
          ],
        });
      },
    },

    venue: {
      middleware: prefetch,
      async handler(context) {
        const { slug } = context.params;
        const data = await context.gql.query<VenueQuery>(venueQuery, { first: 100, slug });
        if (!data.venue) {
          return renderNotFound(context);
        }
        const point = pointOf(data.venue);
        const mapTheme = readerMapTheme(context.request);
        if (point && !data.venue.mapPreviewPath) {
          warmVenueMap(slug, point.latitude, point.longitude, mapTheme);
        } else {
          forgetVenuePlace(slug);
        }
        const [every, root] = await Promise.all([
          withEveryShow(context.gql, data, { venue: { slug } }),
          loadRootData(context),
        ]);
        const { venue } = data;
        const { name } = venue;
        // Where it is, its next show, and how many shows we've been to there
        const place = [venue.city, venue.state].filter(Boolean).join(', ');
        const next = every.shows?.edges[0]?.node;
        const been = every.attended?.count ?? every.attended?.edges.length ?? 0;
        const description = [
          place ? context.t('venues.description.where', { name, place }) : `${name}.`,
          next &&
            context.t('venues.description.next', {
              show: formatArtists(next),
              date: formatDay(next.schedule, context.locale),
            }),
          been > 0 && context.t('venues.description.been', { count: been }),
        ];
        const site = siteUrl(context, root);
        const image = uploadImage(venue.featuredMedia?.[0], name, site);
        const photo = venue.featuredMedia?.find((media) => 'crops' in media);
        const preloadSrc = photo
          ? uploadImageUrl(photo.destination, cropFor(photo, 640).fileName, 640)
          : point
            ? venueMapUrl(venue.slug, mapTheme, point, venue.mapPreviewPath)
            : undefined;
        if (photo) warmOptimizedImage(preloadSrc);
        return renderPage(context, <VenuePage data={every} dark={mapTheme === 'dark'} />, {
          title: name,
          description: description.filter(Boolean).join(' '),
          image,
          head: preloadSrc ? <HeadHints preload={{ src: preloadSrc }} /> : undefined,
          data: [
            musicVenue(site, context.pages, venue, image?.url),
            breadcrumbs(site, [
              { name: context.t('shows.heading'), path: context.pages.shows.index.href() },
              { name, path: context.pages.venue.href({ slug: venue.slug }) },
            ]),
          ],
        });
      },
    },

    videos: {
      middleware: prefetch,
      async handler(context) {
        const { year } = context.params;
        if (year && !isYear(year)) {
          return renderNotFound(context);
        }
        const after = context.url.searchParams.get('after');
        const before = context.url.searchParams.get('before');
        const variables: Variables = {};
        if (before && !after) {
          variables.last = VIDEOS_PER_PAGE;
          variables.before = before;
        } else {
          variables.first = VIDEOS_PER_PAGE;
          if (after) {
            variables.after = after;
          }
        }
        if (year) {
          variables.year = Number(year);
        }
        const { videos } = await context.gql.query<VideosQuery>(videosQuery, variables);
        const title = year ? context.t('videos.titleIn', { year }) : context.t('videos.heading');
        if (!videos) {
          return renderPage(context, null, { title, noindex: true });
        }
        const count = videos.count ?? videos.edges.length;
        // A year without videos is a page of nothing, with nothing to say of it
        const empty = videos.edges.length === 0;
        const description = year
          ? context.t('videos.descriptionIn', { count, year })
          : context.t('videos.description', { count });
        const posters = videos.edges.some(({ node }) => isUpright(node.aspectRatio));
        const firstVideo = videos.edges[0]?.node;
        const videoPreload = firstVideo
          ? videoPicture(
              firstVideo.thumbnails,
              false,
              videoTileSizes(firstVideo.aspectRatio, posters)
            )
          : undefined;
        warmOptimizedImage(videoPreload?.src);
        return renderPage(
          context,
          <VideosPage videos={videos} year={year} search={context.url.searchParams} />,
          {
            title,
            description: empty ? undefined : description,
            image: videoImage(firstVideo),
            head: empty ? undefined : <HeadHints preload={videoPreload} />,
            // A later page is the first page's videos moved along, under an address that lasts
            // only until the next video is added
            noindex: Boolean(after || before) || empty,
          }
        );
      },
    },

    video: {
      middleware: prefetch,
      async handler(context) {
        const { video } = await context.gql.query<VideoQuery>(videoQuery, {
          slug: context.params.slug,
        });
        if (!video) {
          return renderNotFound(context);
        }
        const site = siteUrl(context, await loadRootData(context));
        const description = context.t('videos.watch', { title: video.title });
        const preload = videoPicture(video.thumbnails, true, videoPageSizes(video.aspectRatio));
        warmOptimizedImage(preload.src);
        const mobileThumb = videoPicture(video.thumbnails, false).src;
        if (mobileThumb && mobileThumb !== preload.src) warmOptimizedImage(mobileThumb);
        return renderPage(context, <VideoPage video={video} />, {
          title: video.title,
          description,
          image: videoImage(video),
          head: <HeadHints preload={preload} />,
          type: 'video.other',
          data: [
            videoObject(site, context.pages, video, description),
            breadcrumbs(site, [
              { name: context.t('videos.heading'), path: context.pages.videos.href() },
              { name: video.title, path: context.pages.video.href({ slug: video.slug }) },
            ]),
          ],
        });
      },
    },

    search: {
      middleware: prefetch,
      async handler(context) {
        const search = parseSearch(context.url.searchParams);
        // Without anything to look for, the page is its box
        const data = search.query
          ? await context.gql.query<SearchQuery>(searchQuery, searchVariables(search))
          : undefined;
        // A shared link can outlive its page, or even its whole kind of result.
        if (data && search.kind && !data.search[search.kind].edges.length) {
          const { query: q, kind: type } = search;
          const hasResults = (data.search[type].count ?? 0) > 0;
          if (!hasResults || search.after) {
            return createRedirectResponse(
              context.pages.search.href(undefined, {
                searchParams: hasResults ? { q, type } : { q },
              }),
              302
            );
          }
        }
        return renderPage(context, <SearchPage search={search} results={data?.search} />, {
          title: search.query
            ? context.t('search.title', { query: search.query })
            : context.t('search.heading'),
          // What it finds has pages of its own, and there's no end of searches to list
          noindex: true,
        });
      },
    },

    async podcastFeed(context) {
      const data = await context.gql.query<PodcastFeedQuery>(feedQuery, { first: ALL_EPISODES });
      return new Response(feedTemplate(data, siteUrl(context, data)), {
        headers: {
          'Cache-Control': crawlerCacheControl(data),
          'Content-Type': 'application/xml',
        },
      });
    },

    // Answered even while GraphQL is down, when the site's address is the request's: a crawler
    // that can't read this file stops crawling. That answer is a guess at the address, so it's
    // not one to keep.
    async robots(context) {
      const root = await loadRootData(context);
      return new Response(robotsTemplate(siteUrl(context, root)), {
        headers: {
          'Cache-Control': crawlerCacheControl(root),
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    },

    async sitemap(context) {
      const [entries, root] = await Promise.all([
        sitemapEntries(context.gql),
        loadRootData(context),
      ]);
      return new Response(sitemapTemplate(siteUrl(context, root), entries), {
        headers: { 'Cache-Control': crawlerCacheControl(root), 'Content-Type': 'application/xml' },
      });
    },

    async llms(context) {
      const [summary, root] = await Promise.all([
        context.gql.query<LlmsSummaryQuery>(llmsQuery).catch(() => null),
        loadRootData(context),
      ]);
      return new Response(llmsTemplate(siteUrl(context, root), root, summary), {
        headers: {
          'Cache-Control': summary ? crawlerCacheControl(root) : 'no-store',
          'Content-Type': 'text/markdown; charset=utf-8',
        },
      });
    },

    async og(context) {
      const parsed = parseOgParams(context.params.locale, context.params.card);
      if (!parsed) {
        return new Response('Not Found', { status: 404 });
      }
      const png = await renderOgCard(parsed.locale, parsed.card);
      return new Response(Buffer.from(png), {
        headers: {
          'Cache-Control': 'public, max-age=86400',
          'Content-Type': 'image/png',
        },
      });
    },

    async showsMap(context) {
      const size = parseShowsMapSize(context.params.size);
      const theme = parseVenueMapTheme(context.params.theme);
      if (!size || !theme) {
        return new Response('Not Found', { status: 404 });
      }
      const search = context.url.searchParams;
      let { preview, snapshot, lasting } = keptShowsMap(size, theme, search);
      if (!preview) {
        if (!snapshot) {
          const venues = await venuesWithShows(context.gql);
          const areas = areasOf(venues);
          const bounds = areas.find((area) => area.bounds)?.bounds;
          if (!bounds) {
            return new Response('Not Found', { status: 404 });
          }
          const pins = showsMapPins(venues);
          const hash = rememberShowsMap(bounds, pins);
          snapshot = { bounds, pins };
          lasting = requestedShowsMapHash(search) === hash;
        }
        preview = renderShowsMapImage(snapshot.bounds, snapshot.pins, theme, size);
      }
      try {
        const webp = await preview;
        return new Response(Buffer.from(webp), {
          headers: {
            'Cache-Control': lasting
              ? 'public, max-age=31536000, immutable'
              : 'public, max-age=300',
            'Content-Type': 'image/webp',
          },
        });
      } catch (error) {
        logger.warn({ err: error, size, theme }, 'Could not render shows map');
        return new Response('Map unavailable', {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    },

    async venueMap(context) {
      const theme = parseVenueMapTheme(context.params.theme);
      if (!theme) {
        return new Response('Not Found', { status: 404 });
      }
      const search = context.url.searchParams;
      // The page's own preview is already drawn, or being drawn, by the time the browser asks
      let preview = keptVenueMap(context.params.slug, theme, search);
      let lasting = Boolean(preview);
      if (!preview) {
        const data = await context.gql.query<VenueMapQuery>(venueMapQuery, {
          slug: context.params.slug,
        });
        const point = data.venue ? pointOf(data.venue) : null;
        if (!point) {
          forgetVenuePlace(context.params.slug);
          return new Response('Not Found', { status: 404 });
        }
        // A page opened during the backfill may still have the local fallback URL.
        if (data.venue?.mapPreviewPath) {
          forgetVenuePlace(context.params.slug);
          return createRedirectResponse(
            venueMapUrl(context.params.slug, theme, point, data.venue.mapPreviewPath)
          );
        }
        rememberVenuePlace(context.params.slug, point);
        lasting = namesVenueMap(search, point);
        preview = renderVenueMapImage(point.latitude, point.longitude, theme);
      }
      try {
        const webp = await preview;
        return new Response(Buffer.from(webp), {
          headers: {
            // Another URL for the venue, as one from before it moved, has today's map for a day
            'Cache-Control': lasting
              ? 'public, max-age=31536000, immutable'
              : 'public, max-age=86400',
            'Content-Type': 'image/webp',
          },
        });
      } catch (error) {
        logger.warn({ err: error, slug: context.params.slug, theme }, 'Could not render venue map');
        return new Response('Map unavailable', {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    },

    async image(context) {
      const target = parseImagePath(context.url.pathname);
      if (!target) {
        return new Response('Not Found', { status: 404 });
      }
      try {
        const webp = await renderOptimizedImage(target);
        if (!webp) {
          return new Response('Not Found', {
            status: 404,
            headers: { 'Cache-Control': 'no-store' },
          });
        }
        return new Response(Buffer.from(webp), {
          headers: {
            'Cache-Control': imageCacheControl(target),
            'Content-Type': 'image/webp',
          },
        });
      } catch (error) {
        // The media library accepts originals larger than the optimizer's memory budget.
        if (target.kind === 'u' && error instanceof ImageTooLarge) {
          return createRedirectResponse(error.url);
        }
        logger.warn({ err: error, path: context.url.pathname }, 'Could not optimize image');
        return new Response('Image unavailable', {
          status: 502,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    },

    appleAppSiteAssociation() {
      return Response.json(appleAppSiteAssociation(), {
        headers: { 'Cache-Control': 'public, max-age=3600' },
      });
    },

    assetLinks() {
      const statements = androidAssetLinks();
      return Response.json(statements, {
        headers: {
          'Cache-Control': statements.length > 0 ? 'public, max-age=3600' : 'no-store',
        },
      });
    },

    notFound(context) {
      return renderNotFound(context);
    },
  },
});
