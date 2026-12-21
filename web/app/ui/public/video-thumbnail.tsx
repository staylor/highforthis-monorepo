import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import { isUpright, playerRatio } from './media.ts';
import { merge, sm, text, type Styles } from './styles.ts';
import { pictureBox, PlayButton, youtubePlayer, youtubeUrl } from './video-player.tsx';

interface VideoThumbnailProps {
  href: string;
  dataId: string;
  title: string;
  /** What the link does, for screen readers: the picture is all it holds. */
  playLabel: string;
  src?: string;
  srcset?: string;
  sizes?: string;
  /** The video's width over its height, when that's known. */
  aspectRatio?: number | null;
  /** What a link to the video on YouTube says, where there's one over the video: on its own page. */
  youtubeLabel?: string;
  /** The video opens the page, so its picture loads ahead of others; otherwise it waits until near view. */
  priority?: boolean;
}

// The video's own shape, as wide as there's room for. An upright video is no wider than a
// phone's screen, which it fills. On a wider screen it's also no taller than the window has room
// for under what its own page has over it (the site's header, the title, the link to YouTube),
// so that all of it is in view at once, short of getting too small to watch in a window that
// isn't tall.
const shape = {
  width: '100%',
  aspectRatio: 'var(--ratio)',
  '&[data-upright]': {
    width: 'min(100%, 22.5rem)',
    [sm]: { width: 'min(100%, 22.5rem, max(12rem, calc((100dvh - 18rem) * var(--ratio))))' },
  },
} satisfies Styles;

const picture = css(merge(pictureBox, shape));

const player = css({
  ...shape,
  display: 'block',
  borderRadius: '0.75rem',
  backgroundColor: '#000',
});

// The way to the video on YouTube, a line between a page's title and the video, in the colors
// every link has. It's tall enough to press.
const youtubeLink = css({
  marginBottom: '0.75rem',
  ...text.sm,
  fontWeight: 500,
  '& a': { display: 'inline-flex', minHeight: '1.5rem', alignItems: 'center' },
});

/**
 * A video where it's read about, in a post or on its own page: its picture, in the video's shape,
 * which a click swaps for the YouTube player. Without JavaScript the link still goes to the
 * video's page.
 */
export const VideoThumbnail = clientEntry(
  import.meta.url,
  function VideoThumbnail(handle: Handle<VideoThumbnailProps>) {
    // The video that's playing. Client navigation keeps this where the next page has a video in
    // the same place, and that one hasn't been asked to play.
    let playing: string | undefined;
    let frame: HTMLIFrameElement | undefined;

    return () => {
      const { href, dataId, title, playLabel, src, srcset, sizes, aspectRatio } = handle.props;
      const { youtubeLabel, priority } = handle.props;
      const upright = isUpright(aspectRatio) || undefined;
      const ratio = { '--ratio': String(playerRatio(aspectRatio)) };

      return (
        <>
          {youtubeLabel && (
            <p mix={youtubeLink}>
              <a
                href={youtubeUrl(dataId)}
                target="_blank"
                rel="noreferrer"
                mix={on('click', () => {
                  // It plays there from here on, and not in both places at once
                  playing = undefined;
                  handle.update();
                })}
              >
                {youtubeLabel} →
              </a>
            </p>
          )}
          {playing === dataId ? (
            <iframe
              {...youtubePlayer(dataId)}
              title={title}
              data-upright={upright}
              style={ratio}
              mix={[player, ref((node: HTMLIFrameElement) => (frame = node))]}
            />
          ) : (
            <a
              href={href}
              aria-label={playLabel}
              data-upright={upright}
              style={ratio}
              mix={[
                picture,
                on('click', async (event) => {
                  if (
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey ||
                    event.button !== 0
                  ) {
                    return;
                  }
                  event.preventDefault();
                  playing = dataId;
                  // The player takes the link's place, and the keyboard with it
                  await handle.update();
                  frame?.focus();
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
                  loading={priority ? undefined : 'lazy'}
                  decoding={priority ? 'sync' : 'async'}
                />
              )}
              <PlayButton />
            </a>
          )}
        </>
      );
    };
  }
);
