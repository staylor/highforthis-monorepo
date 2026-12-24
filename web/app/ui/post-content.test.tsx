import * as assert from 'remix/assert';
import { renderToString } from 'remix/component/server';
import { describe, it } from 'remix/test';

import { ListType, type PostContent_EditorStateFragment } from '#/types/graphql.ts';

import { PostContent, postMediaPreload } from './post-content.tsx';

const text = (value: string, format = 0) => ({
  format,
  text: value,
  type: 'text',
});
const block = (type: string, children: object[], fields: object = {}) => ({
  children,
  type,
  ...fields,
});

const render = (...blocks: object[]) =>
  renderToString(
    <PostContent
      listenLabel="Listen on Apple Music"
      playLabel={(title) => `Play ${title}`}
      editorState={{ root: { children: blocks } } as PostContent_EditorStateFragment}
    />
  );

describe('PostContent', () => {
  it('links the catalog title and cover together, with editorial text below', async () => {
    const html = await render(
      {
        type: 'album',
        albumId: '12',
        album: {
          name: 'Glow',
          artistName: 'Alice',
          url: 'https://music.apple.com/us/album/glow/12',
          cover: 'https://art.example/640.jpg',
        },
      },
      block('paragraph', [text('My favorite closer.')]),
      { type: 'album', albumId: '34', album: null }
    );
    assert.match(
      html,
      /href="https:\/\/music.apple.com\/us\/album\/glow\/12"[^>]*><h2[^>]*>Alice – <em>Glow<\/em><\/h2><img[^>]+src="https:\/\/art.example\/640.jpg"[^>]*><\/a><p[^>]*>My favorite closer.<\/p>/
    );
    assert.match(
      html,
      /href="https:\/\/music.apple.com\/us\/album\/34"[^>]*><h2[^>]*>Listen on Apple Music/
    );
  });

  it('shows the title and page a post saved for an album Apple Music can’t be asked about', async () => {
    const html = await render({
      type: 'album',
      albumId: '56',
      album: null,
      artistName: 'Bob',
      name: 'Gone',
      url: 'https://music.apple.com/us/album/gone/56',
    });
    assert.match(
      html,
      /href="https:\/\/music.apple.com\/us\/album\/gone\/56"[^>]*><h2[^>]*>Bob – <em>Gone<\/em><\/h2><\/a>/
    );
  });

  it('gives headings the levels of an outline under the page’s title, whatever their sizes', async () => {
    const heading = (tag: string, value: string) => block('heading', [text(value)], { tag });
    const html = await render(
      heading('h3', 'One'),
      { type: 'album', albumId: '12', album: null, artistName: 'Alice', name: 'Glow' },
      heading('h4', 'Tracks'),
      heading('h2', 'Two'),
      heading('h3', 'Under two'),
      heading('h1', 'Three'),
      heading('h3', ' '),
      heading('h2', 'Under three')
    );
    const headings = [...html.matchAll(/<(h\d) class="([^"]*)"[^>]*>(.*?)<\/h\d>/g)].map(
      ([, tag, look, title]) => ({ tag, look, title: title.replace(/<[^>]+>/g, '') })
    );
    assert.deepEqual(
      headings.map(({ tag, title }) => [tag, title]),
      [
        ['h2', 'One'],
        ['h2', 'Alice – Glow'],
        ['h3', 'Tracks'],
        ['h2', 'Two'],
        ['h3', 'Under two'],
        ['h2', 'Three'],
        ['h3', 'Under three'],
      ]
    );
    // a heading still looks the size its author picked, and an album's title like the third
    const [one, album, , two, underTwo] = headings.map(({ look }) => look);
    assert.equal(one, underTwo);
    assert.equal(one, album);
    assert.notEqual(one, two);
  });

  it('shows every format the editor can give text', async () => {
    const html = await render(
      block('paragraph', [
        text('bold', 1),
        text('italic', 2),
        text('struck', 4),
        text('underlined', 8),
        text('code', 16),
        text('sub', 32),
        text('super', 64),
        text('plain'),
      ])
    );
    assert.match(
      html,
      /<strong>bold<\/strong><em>italic<\/em><s>struck<\/s><u>underlined<\/u><code>code<\/code><sub>sub<\/sub><sup>super<\/sup>plain/
    );
  });

  it('nests the formats of text that has several', async () => {
    const html = await render(
      block('paragraph', [
        text('bold code', 1 | 16),
        text('everything', 1 | 2 | 8),
        text('struck bold', 1 | 4),
      ])
    );
    assert.match(html, /<strong><code>bold code<\/code><\/strong>/);
    assert.match(html, /<strong><em><u>everything<\/u><\/em><\/strong>/);
    assert.match(html, /<strong><s>struck bold<\/s><\/strong>/);
  });

  it('numbers a list from where it starts', async () => {
    const html = await render({
      type: 'list',
      listType: ListType.Number,
      start: 3,
      entries: [
        { type: 'listitem', parentIndex: null },
        { ...text('Third'), parentIndex: 0 },
        { type: 'listitem', parentIndex: null },
        { ...text('Fourth'), parentIndex: 2 },
      ],
    });
    assert.match(html, /<ol[^>]* start="3"/);
    assert.match(html, /<li>Third<\/li><li>Fourth<\/li>/);
  });

  it('bullets a list, keeping its formatting and leaving out empty items', async () => {
    const html = await render({
      type: 'list',
      listType: ListType.Bullet,
      entries: [
        { type: 'listitem', parentIndex: null },
        { ...text('Plain and '), parentIndex: 0 },
        { ...text('bold', 1), parentIndex: 0 },
        { type: 'listitem', parentIndex: null },
        { ...text(' '), parentIndex: 3 },
      ],
    });
    assert.match(html, /<ul/);
    assert.equal([...html.matchAll(/<li/g)].length, 1);
    assert.match(html, /Plain and <strong[^>]*>bold<\/strong>/);
  });

  it('gives images their sizes and descriptions, and loads all but the first as they near the screen', async () => {
    const image = (id: string, altText: string | null) => ({
      type: 'image',
      image: {
        id,
        altText,
        destination: '2024/05',
        crops: [
          { fileName: `${id}-300x0.jpg`, width: 300, height: 200 },
          { fileName: `${id}-640x0.jpg`, width: 640, height: 427 },
        ],
      },
    });

    const html = await render(
      block('paragraph', [text('Intro')]),
      { type: 'image', image: null },
      image('first', 'The band on stage'),
      image('second', null)
    );

    const images = html.match(/<img [^>]*>/g) ?? [];
    assert.equal(images.length, 2);
    const [first = '', second = ''] = images;
    assert.match(first, /src="\/img\/u\/2024\/05\/first-640x0\.webp"/);
    assert.match(
      first,
      /srcset="\/img\/u\/2024\/05\/first-300x0\.webp 300w, \/img\/u\/2024\/05\/first-640x0\.webp 640w"/
    );
    assert.match(first, /alt="The band on stage"/);
    assert.match(first, /width="640"/);
    assert.match(first, /height="427"/);
    assert.match(first, /decoding="sync"/);
    assert.doesNotMatch(first, /loading=/);
    assert.match(second, /alt=""/);
    assert.match(second, /loading="lazy"/);
    assert.match(second, /decoding="async"/);
  });

  it('offers only distinct widths of the body crop in the image and its preload', async () => {
    const image = {
      type: 'image',
      image: {
        id: 'stage',
        destination: '2024/05',
        crops: [
          { fileName: 'stage-300x300.webp', width: 300, height: 300 },
          { fileName: 'stage-640x0.webp', width: 640, height: 360 },
        ],
      },
    };
    const preload = () =>
      postMediaPreload({
        root: { children: [image] },
      } as unknown as PostContent_EditorStateFragment);
    assert.doesNotMatch(await render(image), /300x300|srcset=|sizes=/);
    assert.equal(preload()?.src, '/img/u/2024/05/stage-640x0.webp');
    assert.equal(preload()?.srcset, undefined);

    image.image.crops.push(
      { fileName: 'stage-320x0.webp', width: 320, height: 180 },
      { fileName: 'duplicate-320x0.webp', width: 320, height: 180 }
    );
    const html = await render(image);
    assert.doesNotMatch(html, /300x300|duplicate/);
    assert.match(
      html,
      /srcset="\/img\/u\/2024\/05\/stage-320x0\.webp 320w, \/img\/u\/2024\/05\/stage-640x0\.webp 640w"/
    );
    assert.equal(html.match(/srcset="([^"]+)"/)?.[1], preload()?.srcset);
  });

  it('leaves out an image or a video that is gone', async () => {
    const html = await render(
      { type: 'image', image: null },
      { type: 'video', video: null },
      block('paragraph', [text('Still here')])
    );
    assert.match(html.replace(/<head>.*<\/head>/s, ''), /^<p[^>]*>Still here<\/p>$/);
  });
});
