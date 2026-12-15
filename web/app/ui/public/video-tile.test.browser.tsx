// A video's tile in a grid, and the player it opens over the page. They run in a browser
// (`pnpm test:browser`), since the dialog, what closes it and where the keyboard goes are the
// browser's.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { VideoTile } from './video-tile.tsx';

// The player is YouTube's page, which a test has no business loading: its frame stays empty
const policy = document.createElement('meta');
policy.httpEquiv = 'Content-Security-Policy';
policy.content = "frame-src 'none'";
document.head.append(policy);

const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const UPRIGHT = 9 / 16;

// A frame's shape inside its edges: it has a border here, without the site's styles to take it off
const shape = (frame: Element) => frame.clientWidth / frame.clientHeight;

const tile = (dataId: string, aspectRatio: number | null = UPRIGHT, heading?: 'h2') => (
  <VideoTile
    href={`/video/${dataId}`}
    dataId={dataId}
    title={`Song ${dataId}`}
    playLabel={`Play Song ${dataId}`}
    closeLabel="Close the player"
    youtubeLabel="Watch on YouTube"
    src={PICTURE}
    aspectRatio={aspectRatio}
    heading={heading}
  />
);

function renderTile(t: TestContext, aspectRatio: number | null = UPRIGHT, heading?: 'h2') {
  const view = render(tile('abc', aspectRatio, heading));
  t.after(view.cleanup);
  const link = view.$('a[aria-label="Play Song abc"]') as HTMLAnchorElement;
  const dialog = () => view.$('dialog') as HTMLDialogElement | null;
  return {
    ...view,
    link,
    dialog,
    /** Clicks the picture as someone would, who has the keyboard on it or the mouse over it. */
    async play() {
      link.focus();
      await view.act(() => link.click());
    },
    /** Does what closes the dialog, and waits for it to say it has: that comes a moment later. */
    closing: (how: () => void) =>
      view.act(
        () =>
          new Promise<void>((resolve) => {
            dialog()!.addEventListener('close', () => resolve(), { once: true });
            how();
          })
      ),
  };
}

/**
 * The last to hear of a click: it notes whether the browser was left to follow the link, then
 * keeps the test's page from going there.
 */
function lastToHear(t: TestContext) {
  const click: { followed?: boolean } = {};
  const last = (event: Event) => {
    click.followed = !event.defaultPrevented;
    event.preventDefault();
  };
  addEventListener('click', last);
  t.after(() => removeEventListener('click', last));
  return click;
}

describe('VideoTile', () => {
  it('opens the player over the page, in the shape of the video', async (t) => {
    const { link, dialog, play, $ } = renderTile(t);
    assert.equal(dialog(), null);
    await play();

    const player = dialog()!;
    assert.ok(player.matches(':modal'));
    assert.equal(player.getAttribute('aria-label'), 'Song abc');
    const frame = $('dialog iframe') as HTMLIFrameElement;
    assert.equal(frame.src, 'https://www.youtube.com/embed/abc?autoplay=1&playsinline=1');
    assert.equal(frame.title, 'Song abc');
    assert.match(frame.allow, /autoplay/);

    // Upright, and all of it in the window, under its title's link to the video's page
    assert.ok(Math.abs(shape(frame) - UPRIGHT) < 0.01, String(shape(frame)));
    const box = frame.getBoundingClientRect();
    assert.ok(box.top >= 0 && box.bottom <= innerHeight, `${box.top} to ${box.bottom}`);
    assert.ok(box.left >= 0 && box.right <= innerWidth, `${box.left} to ${box.right}`);
    assert.equal(($('dialog a') as HTMLAnchorElement).getAttribute('href'), '/video/abc');
    assert.equal($('dialog a')!.textContent, 'Song abc');
    // The picture is still under it, to come back to
    assert.ok(link.isConnected);
  });

  it('plays a wide video, or one of no known shape, at 16:9', async (t) => {
    for (const aspectRatio of [16 / 9, null]) {
      const { play, $, cleanup } = renderTile(t, aspectRatio);
      await play();
      const frame = $('dialog iframe')!;
      assert.ok(Math.abs(shape(frame) - 16 / 9) < 0.01, String(shape(frame)));
      const box = frame.getBoundingClientRect();
      assert.ok(box.bottom <= innerHeight && box.right <= innerWidth);
      cleanup();
    }
  });

  it('opens with the keyboard on its close button, which gives it back to the picture', async (t) => {
    const { link, dialog, play, closing, $ } = renderTile(t);
    await play();
    const close = $('dialog button') as HTMLButtonElement;
    assert.equal(close.getAttribute('aria-label'), 'Close the player');
    assert.equal(document.activeElement, close);

    await closing(() => close.click());
    assert.equal(dialog(), null);
    assert.equal($('iframe'), null);
    assert.equal(document.activeElement, link);
  });

  it('takes the player away however the dialog closes, as Escape closes it', async (t) => {
    const { dialog, play, closing, $ } = renderTile(t);
    await play();
    await closing(() => dialog()!.close());
    assert.equal(dialog(), null);
    assert.equal($('iframe'), null);

    // And it opens again, even if reopened before the queued `close` event fires
    await play();
    assert.ok(dialog()?.matches(':modal'));
    dialog()!.close();
    await play();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.ok(dialog()?.matches(':modal'));
  });

  it('closes on a click on the page around the player, and not on one in the player', async (t) => {
    const { dialog, play, act, closing, $ } = renderTile(t);
    await play();
    // Beside the title, in the bar over the player
    await act(() => ($('dialog > div > div') as HTMLElement).click());
    assert.ok(dialog()?.open);

    await closing(() => dialog()!.click());
    assert.equal(dialog(), null);
  });

  it('leaves a click with a key held to the browser, which opens the link elsewhere', async (t) => {
    const { link, dialog, act } = renderTile(t);
    const click = lastToHear(t);
    for (const key of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey']) {
      delete click.followed;
      await act(() =>
        link.dispatchEvent(
          new MouseEvent('click', { bubbles: true, cancelable: true, [key]: true })
        )
      );
      assert.equal(click.followed, true, key);
      assert.equal(dialog(), null, key);
    }
  });

  // YouTube plays some videos only on its own site, and its player here says no more of one
  // than that it's unavailable
  it('links to the video on YouTube from the player, which closes on the way there', async (t) => {
    const { link, dialog, play, closing, $ } = renderTile(t);
    await play();
    const youtube = $('dialog a[target="_blank"]') as HTMLAnchorElement;
    assert.equal(youtube.href, 'https://www.youtube.com/watch?v=abc');
    assert.equal(youtube.rel, 'noreferrer');
    assert.equal(youtube.textContent, 'Watch on YouTube →');
    // Under the title, and over the player
    const title = $('dialog a[href="/video/abc"]')!.getBoundingClientRect();
    const box = youtube.getBoundingClientRect();
    assert.ok(box.top >= title.bottom, `${box.top} under ${title.bottom}`);
    assert.ok(box.bottom <= $('dialog iframe')!.getBoundingClientRect().top);
    assert.ok(box.height >= 24, `${box.height} to press`);

    // It plays there from then on, and not here as well
    const click = lastToHear(t);
    await closing(() => youtube.click());
    assert.equal(click.followed, true);
    assert.equal(dialog(), null);
    assert.equal($('iframe'), null);
    assert.ok(link.isConnected);
  });

  it('is a poster with its title on the picture under a heading, and a bare picture without', async (t) => {
    const poster = renderTile(t, UPRIGHT, 'h2');
    assert.equal(poster.$('a > h2')?.textContent, 'Song abc');
    assert.equal(poster.link.querySelector('img')?.getAttribute('src'), PICTURE);
    poster.cleanup();

    const card = renderTile(t);
    assert.equal(card.$('h2'), null);
    assert.equal(card.link.textContent, '');
  });

  it('is not playing the next video to take its place, as on the next page of them', async (t) => {
    const view = render(tile('abc'));
    t.after(view.cleanup);
    await view.act(() => view.$('a')!.click());
    assert.ok(view.$('dialog'));

    // Client navigation gives the same tile the next page's video
    await view.act(() => view.root.render(tile('xyz')));
    assert.equal(view.$('a')!.getAttribute('aria-label'), 'Play Song xyz');
    assert.equal(view.$('dialog'), null);
    assert.equal(view.$('iframe'), null);
  });
});
