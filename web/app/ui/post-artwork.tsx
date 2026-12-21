import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import type { PostArtwork_PostFragment } from '#/types/graphql.ts';

import { artworkUrl, cropFor, uploadImageUrl } from './public/media.ts';
import { linkHover, merge, type Styles } from './public/styles.ts';

export const postArtworkFragment = gql`
  fragment PostArtwork_post on Post {
    id
    editorState {
      root {
        children {
          ... on AlbumNode {
            album {
              id
              artwork {
                url
              }
            }
          }
          ... on ImageNode {
            image {
              id
              destination
              fileName
              crops {
                fileName
                width
              }
            }
          }
        }
      }
    }
    featuredMedia {
      id
      destination
      ... on ImageUpload {
        fileName
        crops {
          fileName
          width
        }
      }
    }
  }
`;

interface ArtworkImage {
  fileName: string;
  crops: { fileName: string; width: number }[];
  destination: string;
  id: string;
}

interface ImageSource {
  id: string;
  src: (targetWidth: number) => string;
}

interface DisplayImage {
  id: string;
  src: string;
}

const span2 = 'span 2 / span 2';

// The grid for each number of images: three put the first image down the left, five put it
// in a large square beside four small ones
const collageGrids: Record<number, Styles> = {
  2: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
  3: {
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
    '& > :first-child': { gridRow: span2 },
  },
  4: {
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
  },
  5: {
    gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
    gridTemplateRows: 'repeat(2, minmax(0, 1fr))',
    '& > *': { gridColumn: span2 },
    '& > :first-child': { gridRow: span2 },
  },
};

const collageItem = css({ overflow: 'hidden' });

const collageImage = css({
  width: '100%',
  height: '100%',
  objectFit: 'cover',
  transition: 'scale 700ms var(--ease)',
  [linkHover]: { scale: 1.05 },
});

// The stacked images fan out when the card is hovered
const stackImages: Styles[] = [
  {
    zIndex: 30,
    rotate: '-2deg',
    [linkHover]: { translate: '-0.25rem 0', rotate: '-6deg' },
  },
  {
    zIndex: 20,
    translate: '0.25rem 0',
    rotate: '6deg',
    [linkHover]: { translate: '0.5rem 0', rotate: '10deg' },
  },
  {
    zIndex: 10,
    translate: '0.5rem 0',
    rotate: '12deg',
    [linkHover]: { translate: '1rem 0', rotate: '16deg' },
  },
];

const stackImage = {
  position: 'absolute',
  inset: '0.5rem',
  width: '6rem',
  height: '6rem',
  borderRadius: '0.5rem',
  border: '2px solid light-dark(#fff, var(--surface-dark-card))',
  objectFit: 'cover',
  boxShadow: 'var(--shadow-md)',
  transition: 'translate 500ms var(--ease-out), rotate 500ms var(--ease-out)',
} satisfies Styles;

const stackSize = {
  flexShrink: 0,
  width: '7rem',
  height: '7rem',
} satisfies Styles;

function imageSource(image: ArtworkImage): ImageSource {
  return {
    id: image.id,
    src: (targetWidth) =>
      uploadImageUrl(image.destination, cropFor(image, targetWidth).fileName, targetWidth),
  };
}

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomizeImages(images: ImageSource[], seed: string) {
  return images.toSorted(
    (first, second) => hashString(`${seed}:${first.id}`) - hashString(`${seed}:${second.id}`)
  );
}

function postImageSources(post: PostArtwork_PostFragment, seed: string) {
  const editorImages = (post.editorState?.root?.children ?? []).flatMap((node) => {
    if (node && 'album' in node && node.album?.artwork.url) {
      const { url } = node.album.artwork;
      return [
        {
          id: `album-${node.album.id}`,
          src: (targetWidth: number) => artworkUrl(url, targetWidth),
        },
      ];
    }
    return node && 'image' in node && node.image ? imageSource(node.image) : [];
  });
  const preferredImages = editorImages.length
    ? [...new Map(editorImages.map((image) => [image.id, image])).values()]
    : (post.featuredMedia ?? []).flatMap((media) => ('crops' in media ? imageSource(media) : []));

  return randomizeImages(preferredImages, seed);
}

function Collage(sources: ImageSource[], options: { lazy: boolean; priority: boolean }) {
  const visible = sources.slice(0, 5);
  // A single picture fills the card, and the first of three fills its tall half; a priority
  // five-tile lead renders ~424px tall on mobile (440w WebP), and smaller cells fit 220w WebP.
  const visibleImages: DisplayImage[] = visible.map(({ id, src }, index) => ({
    id,
    src: src(
      visible.length === 1 || (visible.length === 3 && index === 0)
        ? 640
        : options.priority && index === 0
          ? 440
          : 220
    ),
  }));

  return (
    <div
      mix={css(
        merge(
          {
            display: 'grid',
            gap: '0.25rem',
            backgroundColor: 'var(--neutral-950)',
            width: '100%',
            height: '100%',
          },
          collageGrids[visibleImages.length]
        )
      )}
    >
      {visibleImages.map(({ id, src }, index) => {
        const highPriority = options.priority && index === 0;
        const lazy = options.lazy && !options.priority;
        return (
          <div key={id} mix={collageItem}>
            <img
              alt=""
              mix={collageImage}
              fetchPriority={highPriority ? 'high' : undefined}
              loading={lazy ? 'lazy' : undefined}
              decoding={highPriority ? 'sync' : 'async'}
              src={src}
            />
          </div>
        );
      })}
    </div>
  );
}

function Stack(images: DisplayImage[]) {
  const visibleImages = images.slice(0, 3);

  if (visibleImages.length === 1) {
    return (
      <div mix={css({ ...stackSize, overflow: 'hidden', borderRadius: '0.5rem' })}>
        <img
          alt=""
          mix={css({
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transition: 'scale 500ms var(--ease)',
            [linkHover]: { scale: 1.05 },
          })}
          loading="lazy"
          src={visibleImages[0].src}
        />
      </div>
    );
  }

  return (
    <div mix={css({ ...stackSize, position: 'relative' })}>
      {visibleImages.map(({ id, src }, index) => (
        <img
          key={id}
          alt=""
          mix={css(merge(stackImage, stackImages[index]))}
          loading="lazy"
          src={src}
        />
      ))}
      {images.length > visibleImages.length && (
        <span
          mix={css({
            position: 'absolute',
            right: 0,
            bottom: 0,
            zIndex: 40,
            borderRadius: '9999px',
            backgroundColor: 'var(--pink)',
            padding: '0.125rem 0.375rem',
            fontSize: '10px',
            fontWeight: 700,
            color: '#fff',
            boxShadow: 'var(--shadow-sm)',
          })}
        >
          +{images.length - visibleImages.length}
        </span>
      )}
    </div>
  );
}

/** Fraction of a collage card covered by its lead (first) image, by tile count. */
const leadCellShare: Record<number, number> = { 1: 1, 2: 0.5, 3: 0.5, 4: 0.25, 5: 1 / 3 };

/**
 * Finds the post card whose lead image will be the largest painted above-the-fold candidate on
 * `/posts` (checking the first two cards, which both appear in a mobile viewport), together with
 * that image's URL and all external image origins used in the first row.
 */
export function postsHeroTarget(
  posts: readonly { node: PostArtwork_PostFragment }[],
  artworkSeed: string
): { postIndices: Set<number>; srcs: string[]; origins: string[] } {
  let bestShare = 0;
  const candidates: { index: number; share: number; src: string }[] = [];
  const origins: string[] = [];

  for (const [index, { node }] of posts.slice(0, 2).entries()) {
    const sources = postImageSources(node, `${artworkSeed}:${node.id}`).slice(0, 5);
    if (sources.length === 0) continue;
    const share = leadCellShare[sources.length] ?? 0;
    if (share > bestShare) bestShare = share;
    const leadWidth = sources.length === 1 || sources.length === 3 ? 640 : 440;
    candidates.push({ index, share, src: sources[0].src(leadWidth) });
    for (const [tileIndex, source] of sources.entries()) {
      origins.push(source.src(tileIndex === 0 ? leadWidth : 220));
    }
  }

  const winners = candidates.filter(({ share }) => share === bestShare);
  return {
    postIndices: new Set(winners.map(({ index }) => index)),
    srcs: winners.map(({ src }) => src),
    origins,
  };
}

export function PostArtwork(
  handle: Handle<{
    post: PostArtwork_PostFragment;
    seed: string;
    variant: 'collage' | 'stack';
    /** Waits until the card is near the screen; off for the first row of the posts page. */
    lazy?: boolean;
    /** Prioritizes the first picture of the first post on the posts page. */
    priority?: boolean;
  }>
) {
  return () => {
    const { post, seed, variant, lazy = true, priority = false } = handle.props;
    const sources = postImageSources(post, seed);
    if (sources.length === 0) {
      return null;
    }
    return variant === 'collage'
      ? Collage(sources, { lazy, priority })
      : Stack(sources.map(({ id, src }) => ({ id, src: src(220) })));
  };
}
