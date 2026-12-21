import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import { isUpright, playerRatio } from './media.ts';
import { colorTransition, lineClamp, merge } from './styles.ts';
import { pictureBox, PlayButton, youtubePlayer, youtubeUrl } from './video-player.tsx';

interface VideoTileProps {
  href: string;
  dataId: string;
  title: string;
  /** What the link does, for screen readers. */
  playLabel: string;
  /** What the player's button does, for screen readers. */
  closeLabel: string;
  /** What the player's link to the video on YouTube says. */
  youtubeLabel: string;
  src?: string;
  srcset?: string;
  sizes?: string;
  /** The video's width over its height, when that's known. */
  aspectRatio?: number | null;
  /**
   * The heading its title is, over the foot of its picture: a poster, which fills its cell of the
   * grid. Without one it's a card's picture, and the card has the title under it.
   */
  heading?: 'h2' | 'h3';
  /** The first picture on a page of videos, so it loads ahead of the rest. */
  priority?: boolean;
  /** Its picture waits to load until it's near the screen. */
  lazy?: boolean;
}

const card = css(merge(pictureBox, { aspectRatio: '16 / 9', marginBottom: '0.75rem' }));

const poster = css(
  merge(pictureBox, {
    position: 'absolute',
    inset: 0,
    // A faint edge, which a dark picture needs on the dark page
    '&::after': {
      content: '""',
      position: 'absolute',
      inset: 0,
      borderRadius: 'inherit',
      boxShadow: 'inset 0 0 0 1px light-dark(transparent, rgb(255 255 255 / 0.08))',
      pointerEvents: 'none',
    },
    // The foot of the picture darkens, for the title to be read on
    '& .shade': {
      position: 'absolute',
      inset: 'auto 0 0',
      height: '60%',
      background:
        'linear-gradient(to top in oklab, rgb(0 0 0 / 0.88), rgb(0 0 0 / 0.55) 32%, transparent)',
    },
    '& .title': {
      position: 'absolute',
      inset: 'auto 0 0',
      padding: '0.75rem',
      color: '#fff',
      fontSize: '0.8125rem',
      lineHeight: 1.3,
      fontWeight: 600,
      textWrap: 'pretty',
    },
    // Cut off inside the padding, which would show the start of a fourth line
    '& .title > span': lineClamp(3),
    // A wide video's picture can come with black bars above and below it, which a box of its
    // shape cuts off. A taller box, as its cell is beside upright posters, would show them. So
    // the picture keeps its shape at the box's height, and is cut at the sides instead.
    '&[data-wide] img': {
      inset: '0 auto 0 50%',
      width: 'auto',
      minWidth: '100%',
      maxWidth: 'none',
      aspectRatio: 'var(--ratio)',
      translate: '-50%',
    },
    // A screen with nothing to hover with shows the play button all along: small and in a
    // corner there, clear of the picture's middle and the title
    '@media (hover: none)': {
      '& .play': { inset: '0.5rem 0.5rem auto auto' },
      '& .play > span': { width: '1.75rem', height: '1.75rem' },
      '& .play svg': { marginLeft: '0.0625rem', width: '1rem', height: '1rem' },
    },
  })
);

// The whole window, so that what's around the player is the page, dimmed, and a click there
// closes it
const dialog = css({
  position: 'fixed',
  inset: 0,
  width: '100%',
  height: '100%',
  maxWidth: 'none',
  maxHeight: 'none',
  padding: '0.75rem',
  background: 'none',
  // Dark, whichever the page is
  colorScheme: 'dark',
  color: '#fff',
  '&[open]': { display: 'grid', placeItems: 'center' },
  '&::backdrop': { backgroundColor: 'rgb(0 0 0 / 0.85)', backdropFilter: 'blur(6px)' },
  '@keyframes hft-player-open': { from: { opacity: 0, scale: 0.97 } },
  '@keyframes hft-player-dim': { from: { opacity: 0 } },
  '&[open] > div': { animation: 'hft-player-open 200ms var(--ease-out)' },
  '&[open]::backdrop': { animation: 'hft-player-dim 200ms var(--ease-out)' },
});

// The video's own shape, as large as the window has room for under the bar, which is two lines
// of title over a link at its tallest: an upright video fills a phone's screen, and a wide one
// a laptop's
const stage = css({
  width: 'min(100%, 80rem, calc((100dvh - 7rem) * var(--ratio)))',
  '& iframe': {
    display: 'block',
    width: '100%',
    aspectRatio: 'var(--ratio)',
    borderRadius: '0.75rem',
    backgroundColor: '#000',
  },
});

const bar = css({
  display: 'flex',
  minHeight: '2.5rem',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.75rem',
  marginBottom: '0.5rem',
});

// The title over the link to YouTube, each tall enough to press without pressing the other
const about = css({
  display: 'flex',
  minWidth: 0,
  flexDirection: 'column',
  alignItems: 'flex-start',
  '& > a': { display: 'flex', minHeight: '1.5rem', alignItems: 'center', lineHeight: 1.3 },
  '& > a:hover': { textDecoration: 'underline', textUnderlineOffset: '0.2em' },
});

const pageLink = css({
  color: '#fff',
  fontSize: '0.875rem',
  fontWeight: 600,
  '&:hover': { color: '#fff' },
  // Cut off in a box of its own: the link's is laid out to be tall enough to press
  '& > span': lineClamp(2),
});

// Quieter than the title, until it's hovered
const youtubeLink = css({
  color: 'rgb(255 255 255 / 0.7)',
  fontSize: '0.75rem',
  fontWeight: 500,
  ...colorTransition,
  '&:hover': { color: '#fff' },
});

const closeButton = css({
  display: 'flex',
  flex: 'none',
  width: '2.5rem',
  height: '2.5rem',
  alignItems: 'center',
  justifyContent: 'center',
  border: '1px solid transparent',
  borderRadius: '9999px',
  backgroundColor: 'rgb(255 255 255 / 0.12)',
  color: '#fff',
  cursor: 'pointer',
  ...colorTransition,
  '&:hover': { backgroundColor: 'rgb(255 255 255 / 0.24)' },
  '& svg': { width: '1.25rem', height: '1.25rem' },
});

/**
 * A video among others in a grid: its picture, which a click opens the YouTube player from. The
 * player opens over the page, in the video's shape and as large as the window allows, since the
 * picture is too small to play in. Its title there is the link to the video's page, which is
 * also where the picture's link goes without JavaScript, or in another tab.
 */
export const VideoTile = clientEntry(
  import.meta.url,
  function VideoTile(handle: Handle<VideoTileProps>) {
    // The video that's playing. Client navigation keeps this where the next page has a video in
    // the same place, and that one hasn't been asked to play.
    let playing: string | undefined;
    let playerDialog: HTMLDialogElement | null = null;

    const close = () => {
      // If the user already reopened the dialog before the queued `close` event ran, keep it open
      if (playerDialog?.open) {
        return;
      }
      playing = undefined;
      playerDialog = null;
      handle.update();
    };

    return () => {
      const { href, dataId, title, playLabel, closeLabel, youtubeLabel } = handle.props;
      const { src, srcset, sizes, aspectRatio, priority, lazy, heading: Title } = handle.props;

      return (
        <>
          <a
            href={href}
            aria-label={playLabel}
            data-wide={(Title && !isUpright(aspectRatio)) || undefined}
            mix={[
              Title ? poster : card,
              on('click', (event) => {
                // A click that opens the link somewhere else, as with ⌘ held, still does
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                  return;
                }
                event.preventDefault();
                playing = dataId;
                if (playerDialog && !playerDialog.open) {
                  playerDialog.showModal();
                }
                handle.update();
              }),
            ]}
          >
            {src && (
              <img
                src={src}
                srcset={srcset}
                sizes={sizes}
                alt=""
                fetchPriority={priority ? 'high' : undefined}
                loading={lazy ? 'lazy' : undefined}
                decoding={priority ? 'sync' : 'async'}
              />
            )}
            {Title && <span class="shade" />}
            <PlayButton />
            {Title && (
              <Title class="title">
                <span>{title}</span>
              </Title>
            )}
          </a>
          {playing === dataId && (
            <dialog
              aria-label={title}
              closedby="any"
              style={{ '--ratio': String(playerRatio(aspectRatio)) }}
              mix={[
                dialog,
                // Modal, so the keyboard stays in it and Escape closes it. It opens on its
                // button: the keys the player takes for itself include Escape.
                ref((node: HTMLDialogElement) => {
                  playerDialog = node;
                  if (!node.open) {
                    node.showModal();
                  }
                }),
                // However it's closed, the player goes with it, and so does the sound
                on('close', close),
                on('click', (event) => {
                  if (event.target === event.currentTarget) {
                    event.currentTarget.close();
                  }
                }),
              ]}
            >
              <div mix={stage}>
                <div mix={bar}>
                  <div mix={about}>
                    <a href={href} mix={pageLink}>
                      <span>{title}</span>
                    </a>
                    <a
                      href={youtubeUrl(dataId)}
                      target="_blank"
                      rel="noreferrer"
                      mix={[
                        youtubeLink,
                        // It plays there from here on, and not in both places at once
                        on('click', (event) => event.currentTarget.closest('dialog')?.close()),
                      ]}
                    >
                      {youtubeLabel} →
                    </a>
                  </div>
                  <button
                    type="button"
                    aria-label={closeLabel}
                    autofocus
                    mix={[
                      closeButton,
                      on('click', (event) => event.currentTarget.closest('dialog')?.close()),
                    ]}
                  >
                    <svg
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      stroke-width={2}
                      stroke-linecap="round"
                      viewBox="0 0 24 24"
                    >
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </div>
                <iframe {...youtubePlayer(dataId)} title={title} />
              </div>
            </dialog>
          )}
        </>
      );
    };
  }
);
