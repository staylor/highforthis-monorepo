import type { Styles } from './styles.ts';

// What a video's picture and its player share, wherever the video is shown: among the others in
// a grid, in a post, or on its own page.

/**
 * A video's picture, before it plays: cut to the box's shape, under a play button. Hovering zooms
 * the picture and shows the button. So does reaching the link with the keyboard, and a screen
 * with nothing to hover with shows the button all along. Add the box's shape, and put a
 * `PlayButton` in it.
 */
export const pictureBox = {
  position: 'relative',
  display: 'block',
  overflow: 'hidden',
  borderRadius: '0.75rem',
  backgroundColor: 'var(--neutral-950)',
  '& img': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transition: 'scale 500ms var(--ease)',
  },
  '&:hover img': { scale: 1.05 },
  '& .play': {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0,
    transition: 'opacity 150ms var(--ease)',
  },
  '& .play > span': {
    display: 'flex',
    width: '3.5rem',
    height: '3.5rem',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '9999px',
    backgroundColor: 'rgb(229 0 130 / 0.9)',
    backdropFilter: 'blur(8px)',
  },
  '& .play svg': {
    marginLeft: '0.125rem',
    width: '1.75rem',
    height: '1.75rem',
    color: '#fff',
  },
  '&:hover .play, &:focus-visible .play': { opacity: 1 },
  '@media (hover: none)': { '& .play': { opacity: 1 } },
} satisfies Styles;

/** The play button over a video's picture, in a `pictureBox`. */
export function PlayButton() {
  return () => (
    <span class="play">
      <span>
        <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
          <path d="M8 5v14l11-7z" />
        </svg>
      </span>
    </span>
  );
}

/**
 * A video's page on YouTube. YouTube lets some videos play nowhere else, music's owners having
 * said so, and its player on another site says only that such a video is unavailable.
 */
export const youtubeUrl = (dataId: string) =>
  `https://www.youtube.com/watch?v=${encodeURIComponent(dataId)}`;

/**
 * What an `<iframe>` needs, besides its title, to be YouTube's player for a video, playing as
 * soon as it loads. It plays where the page has put it, in the shape the page gave it, rather
 * than take over a phone's screen.
 */
export const youtubePlayer = (dataId: string) => ({
  src: `https://www.youtube.com/embed/${encodeURIComponent(dataId)}?autoplay=1&playsinline=1`,
  allow: 'autoplay; encrypted-media; picture-in-picture',
  allowFullScreen: true,
});
