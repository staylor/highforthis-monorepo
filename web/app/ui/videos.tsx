import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import type { Locale } from '#/lib/locales.ts';
import { pagesIn } from '#/routes.ts';
import type { Video_VideoFragment, Videos_VideosFragment } from '#/types/graphql.ts';

import { getApp } from './app-context.tsx';
import { Link } from './link.tsx';
import { isUpright, playerRatio, videoPicture } from './public/media.ts';
import {
  cardGrid,
  lg,
  md,
  merge,
  pinkButton,
  quietButton,
  sm,
  text,
  type Styles,
} from './public/styles.ts';
import { VideoThumbnail } from './public/video-thumbnail.tsx';
import { VideoTile } from './public/video-tile.tsx';

export const videoFragment = gql`
  fragment Video_video on Video {
    id
    aspectRatio
    dataId
    slug
    title
    thumbnails {
      height
      url
      width
    }
  }
`;

export const videosFragment = gql`
  fragment Videos_videos on Query {
    videos(after: $after, before: $before, first: $first, last: $last, year: $year) {
      count
      edges {
        cursor
        node {
          ...Video_video
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
      }
    }
  }
  ${videoFragment}
`;

/**
 * A video to play where it is, in its own shape: on its own page, which has its title already, or
 * in a post (`embed`), over its title.
 */
export function Video(
  handle: Handle<{
    video: Video_VideoFragment;
    /** What its picture's link does, for screen readers: "Play" and the video's title. */
    playLabel: string;
    /** What a link to it on YouTube says, on a page that has one over the video: its own. */
    youtubeLabel?: string;
    embed?: boolean;
    /** The page's language, for the link to the video's own page. */
    locale: Locale;
  }>
) {
  return () => {
    const { video, playLabel, youtubeLabel, embed = false } = handle.props;
    if (!video) {
      return null;
    }
    const href = pagesIn(handle.props.locale).video.href({ slug: video.slug });
    const thumbnail = (
      <VideoThumbnail
        href={href}
        dataId={video.dataId}
        title={video.title}
        playLabel={playLabel}
        youtubeLabel={youtubeLabel}
        aspectRatio={video.aspectRatio}
        priority={!embed}
        {...videoPicture(
          video.thumbnails,
          !embed,
          embed ? '(min-width: 43rem) 40rem, calc(100vw - 3rem)' : undefined
        )}
      />
    );

    if (!embed) {
      return thumbnail;
    }

    return (
      <>
        {thumbnail}
        <h3 mix={css({ marginBottom: '1.5rem', ...text.base })}>
          <Link href={href}>{video.title}</Link>
        </h3>
      </>
    );
  };
}

/** The heading a video's title is in a grid of them: one level below the heading over the grid. */
type TitleHeading = 'h2' | 'h3';

/**
 * How many columns the posters are in at each width, by the name `data-hide` has for the width,
 * and how many of them a wide video's poster takes: all of them where they're three across, as
 * it takes both on a phone, and half of them where they're four or six. Across three of six it's
 * as tall as the upright posters beside it. Across two of four it would be shorter than they
 * are, so there it's as tall as its row, with its picture cut at the sides.
 */
const POSTERS = {
  sm: { columns: 3, wide: 3 },
  md: { columns: 4, wide: 2 },
  lg: { columns: 6, wide: 3 },
};
const columns = (count: number) => `repeat(${count}, minmax(0, 1fr))`;

/**
 * How wide an upright poster's picture is drawn, for `sizes`. YouTube's pictures are all wide
 * frames with an upright video in their middle, and a poster shows that middle at its own height,
 * so the picture is wider than the poster by the frame's shape over the video's. The frame is
 * taken as 4:3, the shape of the sizes between the narrowest and the widest.
 */
function uprightSizes(aspectRatio: number) {
  const scale = (4 / 3 / aspectRatio).toFixed(2);
  return [
    `(min-width: 64rem) calc(13rem * ${scale})`,
    `(min-width: 48rem) calc(23vw * ${scale})`,
    `(min-width: 40rem) calc(31vw * ${scale})`,
    `calc((100vw - 3.75rem) / 2 * ${scale})`,
  ].join(', ');
}

/**
 * How many videos a page asks for: two rows of posters at their six across, which is whole rows
 * of four, three and two as well.
 */
export const VIDEOS_PER_PAGE = 12;
const PREVIEW_ROWS = 2;
// As many cards as the home page had before any video was upright
const PREVIEW_CARDS = 9;

/**
 * Which of a grid's tiles are left out of its first rows, each tile taking the columns it spans.
 * They're packed as the grid packs them: a tile too wide for what's left of a row starts the
 * next one, and a later tile that does fit takes the space. So a tile that fits nowhere is left
 * out, and the ones after it still have their chance.
 */
export function overflowing(spans: number[], columns: number, rows: number) {
  const taken = Array.from({ length: rows }, () => 0);
  return spans.map((span) => {
    const row = taken.findIndex((cells) => cells + span <= columns);
    if (row < 0) {
      return true;
    }
    taken[row] += span;
    return false;
  });
}

// Posters: each video in its own shape, six to a row on a wide screen. The rows are packed, so a
// wide video's poster doesn't leave a gap where it started a new one.
const posterGrid = {
  display: 'grid',
  gridAutoFlow: 'dense',
  // Said outright: left to itself, a tile with a shape of its own keeps that shape rather than
  // fill its cell, and a row with both shapes in it would be ragged
  placeItems: 'stretch',
  gap: '0.75rem',
  gridTemplateColumns: columns(2),
  [sm]: { gap: '1rem', gridTemplateColumns: columns(POSTERS.sm.columns) },
  [md]: { gridTemplateColumns: columns(POSTERS.md.columns) },
  [lg]: { gridTemplateColumns: columns(POSTERS.lg.columns) },
} satisfies Styles;

// Only the tile's link disappears at a breakpoint. Its dialog stays in the top layer on rotation.
// The link has its own Remix CSS layer that sets display: block.
const hiddenPoster = {
  display: 'contents',
  '& > a': { display: 'none !important' },
} satisfies Styles;

// The home page's posters: two rows of them, the tiles that don't fit at a width left out by
// `data-hide`. A phone has one row instead, to swipe through, which runs to the screen's edges.
const posterPreview = merge(posterGrid, {
  '@media (width < 40rem)': {
    gridTemplateColumns: 'none',
    gridAutoFlow: 'column dense',
    gridAutoColumns: '42%',
    marginInline: '-1.5rem',
    paddingInline: '1.5rem',
    overflowX: 'auto',
    overscrollBehaviorX: 'contain',
    scrollPaddingInline: '1.5rem',
    scrollSnapType: 'x mandatory',
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' },
    '& > *': { scrollSnapAlign: 'start' },
  },
  '@media (40rem <= width < 48rem)': { '& > [data-hide~="sm"]': hiddenPoster },
  '@media (48rem <= width < 64rem)': { '& > [data-hide~="md"]': hiddenPoster },
  [lg]: { '& > [data-hide~="lg"]': hiddenPoster },
});

// A poster's cell, which has the video's shape until its row is taller: the picture fills it
const posterCell = css({
  position: 'relative',
  minWidth: 0,
  aspectRatio: 'var(--ratio)',
  '&[data-wide]': {
    gridColumn: 'span 2',
    [sm]: { gridColumn: `span ${POSTERS.sm.wide}` },
    [md]: { gridColumn: `span ${POSTERS.md.wide}` },
    [lg]: { gridColumn: `span ${POSTERS.lg.wide}` },
  },
});

const previousPage = css(quietButton);
const nextPage = css(pinkButton);

/**
 * A grid of videos. One with an upright video in it is a grid of posters, each video in its own
 * shape with its title on its picture. One without is a grid of cards, which suits wide videos
 * better. Previous/next are plain links, which work without JavaScript and are intercepted for
 * client navigation with it.
 */
export function Videos(
  handle: Handle<{
    videos: NonNullable<Videos_VideosFragment['videos']>;
    /**
     * A few of the videos under a section's heading, as on the home page: as many as fill two
     * rows, or a row to swipe through on a phone, without links to the rest.
     */
    preview?: boolean;
    /** Whether a preview opens near the top of the page, as when few shows precede it. */
    aboveFold?: boolean;
    search?: URLSearchParams;
    /** For a grid under a section's own heading, as on the home page. */
    heading?: TitleHeading;
  }>
) {
  const { t, pages } = getApp(handle);

  return () => {
    const { videos, preview = false, aboveFold = !preview, search } = handle.props;
    const { heading: Title = 'h2' } = handle.props;
    // The links page from the first and last videos here, so a page without any has neither
    const first = videos.edges.at(0);
    const last = videos.edges.at(-1);
    const hasPrevious = first && (videos.pageInfo.hasPreviousPage || search?.get('after'));
    const hasNext = last && (videos.pageInfo.hasNextPage || search?.get('before'));

    const posters = videos.edges.some(({ node }) => isUpright(node.aspectRatio));
    const edges = preview && !posters ? videos.edges.slice(0, PREVIEW_CARDS) : videos.edges;
    // The pictures in the first row of a page of videos are on the screen as it opens, so they
    // load right away. A mobile home-page preview shows only the first couple of tiles at once.
    const firstRow = !aboveFold ? 0 : preview ? 2 : posters ? POSTERS.lg.columns : 3;
    // The widths the home page leaves each poster out at, as its second row ends
    const leftOut = Object.entries(preview && posters ? POSTERS : {}).map(([width, layout]) => ({
      width,
      tiles: overflowing(
        edges.map(({ node }) => (isUpright(node.aspectRatio) ? 1 : layout.wide)),
        layout.columns,
        PREVIEW_ROWS
      ),
    }));

    return (
      <>
        <div mix={css(posters ? (preview ? posterPreview : posterGrid) : cardGrid)}>
          {edges.length === 0 && <p>{t('videos.noFound')}</p>}
          {edges.map(({ node }, index) => {
            const href = pages.video.href({ slug: node.slug });
            const tile = (
              <VideoTile
                href={href}
                dataId={node.dataId}
                title={node.title}
                playLabel={t('videos.play', { title: node.title })}
                closeLabel={t('videos.close')}
                youtubeLabel={t('videos.youtube')}
                aspectRatio={node.aspectRatio}
                heading={posters ? Title : undefined}
                priority={aboveFold && index === 0}
                lazy={index >= firstRow}
                {...videoPicture(
                  node.thumbnails,
                  false,
                  posters && isUpright(node.aspectRatio)
                    ? uprightSizes(playerRatio(node.aspectRatio))
                    : '(min-width: 64rem) 25rem, (min-width: 48rem) 46vw, calc(100vw - 3rem)'
                )}
              />
            );
            if (!posters) {
              return (
                <article key={node.id}>
                  {tile}
                  <Title mix={css({ fontSize: '1rem', lineHeight: 1.375, fontWeight: 600 })}>
                    <Link href={href}>{node.title}</Link>
                  </Title>
                </article>
              );
            }
            const hide = leftOut.flatMap(({ width, tiles }) => (tiles[index] ? [width] : []));
            return (
              <article
                key={node.id}
                mix={posterCell}
                style={{ '--ratio': String(playerRatio(node.aspectRatio)) }}
                data-wide={!isUpright(node.aspectRatio) || undefined}
                data-hide={hide.join(' ') || undefined}
              >
                {tile}
              </article>
            );
          })}
        </div>
        {!preview && (hasPrevious || hasNext) && (
          <div
            mix={css({
              marginTop: '2.5rem',
              display: 'flex',
              justifyContent: 'center',
              gap: '0.75rem',
            })}
          >
            {hasPrevious && (
              <Link href={`?before=${first.cursor}`} mix={previousPage}>
                ← {t('videos.previous')}
              </Link>
            )}
            {hasNext && (
              <Link href={`?after=${last.cursor}`} mix={nextPage}>
                {t('videos.next')} →
              </Link>
            )}
          </div>
        )}
      </>
    );
  };
}
