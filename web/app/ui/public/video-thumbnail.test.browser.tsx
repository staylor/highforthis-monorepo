// A video where it's read about, which plays in place. It runs in a browser (`pnpm test:browser`),
// since the player's shape and where the keyboard goes are the browser's.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { VideoThumbnail } from './video-thumbnail.tsx';

// The player is YouTube's page, which a test has no business loading: its frame stays empty
const policy = document.createElement('meta');
policy.httpEquiv = 'Content-Security-Policy';
policy.content = "frame-src 'none'";
document.head.append(policy);

const PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const UPRIGHT = 9 / 16;

const thumbnail = (dataId: string, aspectRatio: number | null, youtubeLabel?: string) => (
  <VideoThumbnail
    href={`/video/${dataId}`}
    dataId={dataId}
    title={`Song ${dataId}`}
    playLabel={`Play Song ${dataId}`}
    youtubeLabel={youtubeLabel}
    src={PICTURE}
    aspectRatio={aspectRatio}
  />
);

function renderThumbnail(t: TestContext, aspectRatio: number | null, youtubeLabel?: string) {
  const view = render(thumbnail('abc', aspectRatio, youtubeLabel));
  t.after(view.cleanup);
  // Inside its edges: a frame has a border here, without the site's styles to take it off
  const size = (node: Element) => ({ width: node.clientWidth, height: node.clientHeight });
  const shape = (node: Element) => node.clientWidth / node.clientHeight;
  return {
    ...view,
    size,
    shape,
    /** The picture, which is a link to the video's page. */
    link: () => view.$('a[aria-label]') as HTMLAnchorElement | null,
    youtube: () => view.$('a[target="_blank"]') as HTMLAnchorElement | null,
  };
}

describe('VideoThumbnail', () => {
  it('swaps its picture for the player, which takes the keyboard', async (t) => {
    const { link, act, $ } = renderThumbnail(t, 16 / 9);
    assert.equal(link()!.getAttribute('aria-label'), 'Play Song abc');
    assert.equal(link()!.getAttribute('href'), '/video/abc');
    assert.equal($('iframe'), null);

    await act(() => link()!.click());
    assert.equal(link(), null);
    const frame = $('iframe') as HTMLIFrameElement;
    assert.equal(frame.src, 'https://www.youtube.com/embed/abc?autoplay=1&playsinline=1');
    assert.equal(frame.title, 'Song abc');
    assert.equal(document.activeElement, frame);
  });

  it("has the video's shape before and while it plays, and no more width than a phone's", async (t) => {
    const { link, act, size, shape, $, container } = renderThumbnail(t, UPRIGHT);
    container.style.width = '800px';
    const picture = size(link()!);
    assert.ok(Math.abs(shape(link()!) - UPRIGHT) < 0.01, String(shape(link()!)));
    assert.ok(picture.width > 0 && picture.width <= 360, String(picture.width));

    await act(() => link()!.click());
    assert.deepEqual(size($('iframe')!), picture);
  });

  it('is as wide as its column at 16:9 for a wide video, or one of no known shape', async (t) => {
    for (const aspectRatio of [16 / 9, null]) {
      const { link, act, size, shape, $, container, cleanup } = renderThumbnail(t, aspectRatio);
      container.style.width = '800px';
      assert.deepEqual(size(link()!), { width: 800, height: 450 });

      await act(() => link()!.click());
      assert.deepEqual(size($('iframe')!), { width: 800, height: 450 });
      assert.ok(Math.abs(shape($('iframe')!) - 16 / 9) < 0.01);
      cleanup();
    }
  });

  // YouTube plays some videos only on its own site, and its player here says no more of one
  // than that it's unavailable
  it('has a link to the video on YouTube over it where it is given one, as on its own page', async (t) => {
    const { link, youtube, act, $ } = renderThumbnail(t, UPRIGHT, 'Watch on YouTube');
    assert.equal(youtube()!.href, 'https://www.youtube.com/watch?v=abc');
    assert.equal(youtube()!.rel, 'noreferrer');
    assert.equal(youtube()!.textContent, 'Watch on YouTube →');
    const box = () => youtube()!.getBoundingClientRect();
    assert.ok(box().bottom <= link()!.getBoundingClientRect().top);
    assert.ok(box().height >= 24, `${box().height} to press`);

    // It's still over the video while that plays, which is when YouTube says it can't be
    await act(() => link()!.click());
    assert.ok(box().bottom <= $('iframe')!.getBoundingClientRect().top);

    // It plays there from then on, and not here as well: the picture is back
    let followed: boolean | undefined;
    // The last to hear of the click, which keeps the test's page from going there
    const last = (event: Event) => {
      followed = !event.defaultPrevented;
      event.preventDefault();
    };
    addEventListener('click', last);
    t.after(() => removeEventListener('click', last));
    await act(() => youtube()!.click());
    assert.equal(followed, true);
    assert.equal($('iframe'), null);
    assert.equal(link()!.getAttribute('aria-label'), 'Play Song abc');
  });

  it('has no link to YouTube where it is given none, as in a post', (t) => {
    const { youtube, link } = renderThumbnail(t, UPRIGHT);
    assert.equal(youtube(), null);
    assert.ok(link());
  });

  it('is not playing the next video to take its place', async (t) => {
    const { link, act, root, $ } = renderThumbnail(t, UPRIGHT);
    await act(() => link()!.click());
    assert.ok($('iframe'));

    // Client navigation gives the same component the next page's video
    await act(() => root.render(thumbnail('xyz', 16 / 9)));
    assert.equal($('iframe'), null);
    assert.equal(link()!.getAttribute('aria-label'), 'Play Song xyz');
  });

  it('lets a modified click open the video page in a new tab', async (t) => {
    const { link, act, $ } = renderThumbnail(t, 16 / 9);
    let defaultPrevented = false;
    const stopNavigation = (event: MouseEvent) => {
      defaultPrevented = event.defaultPrevented;
      event.preventDefault();
    };
    addEventListener('click', stopNavigation);
    t.after(() => removeEventListener('click', stopNavigation));

    await act(() => {
      link()!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true })
      );
    });
    assert.equal(defaultPrevented, false);
    assert.equal($('iframe'), null);
  });
});
