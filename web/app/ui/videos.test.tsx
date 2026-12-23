import * as assert from 'remix/assert';
import { renderToString } from 'remix/component/server';
import { describe, it } from 'remix/test';

import { getT } from '#/lib/i18n.ts';
import { routes } from '#/routes.ts';
import type { Videos_VideosFragment } from '#/types/graphql.ts';
import { AppProvider, type AppValue } from '#/ui/app-context.tsx';

import { overflowing, Videos } from './videos.tsx';

type Connection = NonNullable<Videos_VideosFragment['videos']>;

const app: AppValue = {
  t: getT(),
  locale: 'en',
  pages: routes,
  root: {} as AppValue['root'],
  pathname: '/videos',
};

const UPRIGHT = 9 / 16;
const WIDE = 16 / 9;
const onePage = { hasNextPage: false, hasPreviousPage: false };

const posterOf = (id: string, shape: 'upright' | 'wide-1.78') =>
  `posters/v1/youtube-${id}/${shape}/maxresdefault-0`;

// A video YouTube hasn't said the shape of, unless it's given one
const video = (id: string, aspectRatio: number | null = null): Connection['edges'][number] => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    dataId: `youtube-${id}`,
    slug: `video-${id}`,
    title: `Video ${id}`,
    aspectRatio,
    posterPath: posterOf(id, aspectRatio === UPRIGHT ? 'upright' : 'wide-1.78'),
    thumbnails: [
      { height: 480, url: `https://i.ytimg.com/vi/youtube-${id}/sddefault.jpg`, width: 640 },
      { height: 720, url: `https://i.ytimg.com/vi/youtube-${id}/maxresdefault.jpg`, width: 1280 },
    ],
  },
});

const upright = (count: number) =>
  Array.from({ length: count }, (_, index) => video(String(index + 1), UPRIGHT));

const render = (
  edges: Connection['edges'],
  pageInfo: Connection['pageInfo'] = onePage,
  props: { search?: URLSearchParams; heading?: 'h3'; preview?: boolean } = {}
) =>
  renderToString(
    <AppProvider value={app}>
      <Videos videos={{ count: edges.length, edges, pageInfo }} {...props} />
    </AppProvider>
  );

const links = (html: string) =>
  Array.from(html.matchAll(/<a[^>]* href="(\?[^"]*)"/g), ([, href]) => href);

// Each video's cell of the grid: what it's marked with, and what's in it
const cells = (html: string) =>
  Array.from(html.matchAll(/<article([^>]*)>(.*?)<\/article>/gs), ([, marks, inside]) => ({
    wide: /data-wide/.test(marks),
    hide: /data-hide="([^"]*)"/.exec(marks)?.[1] ?? '',
    lazy: /loading="lazy"/.test(inside),
    inside,
  }));

describe('overflowing', () => {
  it('leaves out the tiles its rows have no room for', () => {
    assert.deepEqual(overflowing([1, 1, 1, 1, 1], 2, 2), [false, false, false, false, true]);
    assert.deepEqual(overflowing([], 6, 2), []);
  });

  it('starts a row for a tile too wide for what is left, and fills the space after it', () => {
    // 1 1 1 +1 over 2 2: the sixth tile takes the column the first wide one had no room in
    assert.deepEqual(overflowing([1, 1, 1, 2, 2, 1, 1], 4, 2), [
      false,
      false,
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('gives the tiles after one that fits nowhere their chance', () => {
    assert.deepEqual(overflowing([1, 1, 3, 3, 1], 3, 2), [false, false, false, true, false]);
  });
});

describe('Videos', () => {
  it('pages back from its first video and on from its last', async () => {
    const html = await render([video('1'), video('2'), video('3')], {
      hasNextPage: true,
      hasPreviousPage: true,
    });
    assert.deepEqual(links(html), ['?before=cursor-1', '?after=cursor-3']);
  });

  it('pages back to where it came from, and on to where it went back from', async () => {
    assert.deepEqual(
      links(await render([video('4')], onePage, { search: new URLSearchParams('after=cursor-3') })),
      ['?before=cursor-4']
    );
    assert.deepEqual(
      links(
        await render([video('1')], onePage, { search: new URLSearchParams('before=cursor-2') })
      ),
      ['?after=cursor-1']
    );
  });

  it("titles each video a level below the page's heading, or a section's when asked", async () => {
    const page = await render([video('1'), video('2')]);
    assert.equal(page.match(/<h2[ >]/g)?.length, 2);
    assert.doesNotMatch(page, /<h1[ >]/);

    const section = await render([video('1')], onePage, { heading: 'h3' });
    assert.match(section, /<h3[^>]*><a [^>]*href="\/video\/video-1"[^>]*>Video 1<\/a><\/h3>/);
    assert.doesNotMatch(section, /<h[12][ >]/);

    const posters = await render([video('1', UPRIGHT)], onePage, { heading: 'h3' });
    assert.match(posters, /<h3 class="title"><span>Video 1<\/span><\/h3>/);
    assert.doesNotMatch(posters, /<h[12][ >]/);
  });

  it('has no links on a single page', async () => {
    const html = await render([video('1')]);
    assert.deepEqual(links(html), []);
  });

  it('says so when a page has no videos, as past the last one', async () => {
    const html = await render([], onePage, { search: new URLSearchParams('after=cursor-9') });
    assert.match(html, /No videos found\./);
    assert.deepEqual(links(html), []);
  });

  it('shows wide videos as cards: each picture plays, over the link to its page', async () => {
    const html = await render([video('1', WIDE), video('2')]);
    const [first, second] = cells(html);
    assert.match(
      first.inside,
      /<a href="\/video\/video-1" aria-label="Play Video 1"[^>]*><img [^>]*>.*?<\/a>.*<h2[^>]*><a [^>]*href="\/video\/video-1"[^>]*>Video 1<\/a><\/h2>$/
    );
    assert.doesNotMatch(html, /class="(title|shade)"/);
    // Cards are all one shape, so none is marked as the wide one among posters
    assert.deepEqual([first.wide, second.wide], [false, false]);
  });

  it('shows posters once a video is upright: each title on its own picture', async () => {
    const html = await render([video('1', UPRIGHT), video('2', WIDE), video('3')]);
    const [first, second, third] = cells(html);
    // The picture is the one link, and the title is in it
    assert.match(
      first.inside,
      /<a href="\/video\/video-1" aria-label="Play Video 1"[^>]*>.*<h2 class="title"><span>Video 1<\/span><\/h2><\/a>/
    );
    assert.equal(first.inside.match(/<a /g)?.length, 1);
    // A wide video's poster takes more columns, and so does one of a video of no known shape
    assert.deepEqual([first.wide, second.wide, third.wide], [false, true, true]);
    assert.match(second.inside, /<a [^>]*data-wide="true"/);
    assert.doesNotMatch(first.inside, /data-wide/);
  });

  it('asks for each picture at the size of a tile, and sharper for a sharper screen', async () => {
    const [first, second] = cells(await render([video('1', WIDE), video('2', UPRIGHT)]));
    const wide = `/img/u/${posterOf('1', 'wide-1.78')}`;
    assert.ok(
      first.inside.includes(
        `<img src="${wide}/640.webp" srcset="${wide}/320.webp 320w, ${wide}/480.webp 480w, ${wide}/640.webp 640w, ${wide}/1280.webp 1280w" sizes="(min-width: 64rem) 25rem, `
      )
    );
    const middle = `/img/u/${posterOf('2', 'upright')}`;
    assert.ok(
      second.inside.includes(
        `<img src="${middle}/400.webp" srcset="${middle}/260.webp 260w, ${middle}/320.webp 320w, ${middle}/400.webp 400w" sizes="(min-width: 64rem) 13rem, `
      )
    );
  });

  it("has YouTube's own picture of a video whose poster isn't saved yet", async () => {
    const { node, cursor } = video('1', UPRIGHT);
    const [first] = cells(await render([{ cursor, node: { ...node, posterPath: null } }]));
    assert.match(
      first.inside,
      /<img src="https:\/\/i\.ytimg\.com\/vi\/youtube-1\/sddefault\.jpg" /
    );
    assert.doesNotMatch(first.inside, /srcset|sizes=/);
  });

  it("loads the pictures in a page's first row with the page, and the rest later", async () => {
    const posters = cells(await render(upright(8)));
    assert.deepEqual(
      posters.map(({ lazy }) => lazy),
      [false, false, false, false, false, false, true, true]
    );

    const cards = cells(await render(['1', '2', '3', '4'].map((id) => video(id))));
    assert.deepEqual(
      cards.map(({ lazy }) => lazy),
      [false, false, false, true]
    );
    assert.match(cards[0].inside, /fetchpriority="high"/);
    assert.doesNotMatch(cards[1].inside, /fetchpriority=/);
  });

  it('leaves no poster out of a whole page of them', async () => {
    const html = await render(upright(12));
    assert.equal(cells(html).length, 12);
    assert.ok(cells(html).every(({ hide }) => hide === ''));
  });

  describe('as a preview', () => {
    it('has two rows of posters at each width, and no links to the rest', async () => {
      const html = await render(
        upright(12),
        { hasNextPage: true, hasPreviousPage: false },
        {
          preview: true,
        }
      );
      assert.deepEqual(links(html), []);
      // Three across, then four, then six
      assert.deepEqual(
        cells(html).map(({ hide }) => hide),
        ['', '', '', '', '', '', 'sm', 'sm', 'sm md', 'sm md', 'sm md', 'sm md']
      );
      // The section is down the page, so every picture waits until it's near the screen
      assert.ok(cells(html).every(({ lazy }) => lazy));
    });

    it("makes room for a wide video's poster: a row of three, half a row of four or six", async () => {
      const edges = [video('wide', WIDE), ...upright(11)];
      const html = await render(edges, onePage, { preview: true });
      assert.deepEqual(
        cells(html).map(({ hide }) => hide),
        ['', '', '', '', 'sm', 'sm', 'sm', 'sm md', 'sm md', 'sm md', 'sm md lg', 'sm md lg']
      );
    });

    it('has nine cards when no video is upright, as three rows of them', async () => {
      const edges = Array.from({ length: 12 }, (_, index) => video(String(index + 1), WIDE));
      const html = await render(edges, onePage, { preview: true });
      assert.equal(cells(html).length, 9);
      assert.ok(cells(html).every(({ hide }) => hide === ''));
    });
  });
});
