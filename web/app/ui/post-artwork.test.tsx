import * as assert from 'remix/assert';
import { renderToString } from 'remix/component/server';
import { describe, it } from 'remix/test';

import type { PostArtwork_PostFragment } from '#/types/graphql.ts';

import { PostArtwork } from './post-artwork.tsx';

function image(id: string, widths = [300, 640]) {
  return {
    crops: widths.map((width) => ({ fileName: `${id}-${width}x0.jpg`, width })),
    destination: 'posts',
    id,
    fileName: id + '.jpg',
  };
}

function post(editorImageCount: number): PostArtwork_PostFragment {
  return {
    id: 'post-1',
    editorState: {
      root: {
        children: Array.from({ length: editorImageCount }, (_, index) => ({
          image: image(`editor-${index + 1}`),
        })),
      },
    },
    featuredMedia: [image('featured')],
  };
}

const sources = (html: string) =>
  [...html.matchAll(/<img[^>]* src="([^"]+)"/g)].map(([, src]) => src);

describe('PostArtwork', () => {
  it('builds a deterministic randomized collage from five unique editor images', async () => {
    const data = post(10);
    data.editorState?.root?.children?.push(data.editorState.root.children[0]);
    const sourcesForSeed = async (seed: string) =>
      sources(await renderToString(<PostArtwork post={data} seed={seed} variant="collage" />));

    const collage = await sourcesForSeed('page-a');
    assert.equal(collage.length, 5);
    assert.equal(new Set(collage).size, 5);
    assert.ok(collage.every((src) => src.includes('/editor-')));
    assert.deepEqual(await sourcesForSeed('page-a'), collage);
    assert.notDeepEqual(await sourcesForSeed('page-b'), collage);
  });

  it('uses an Apple Music cover once alongside uploaded images', async () => {
    const data = post(1);
    const album = { id: '1', artwork: { url: 'https://art.example/{w}x{h}.jpg' } };
    data.editorState?.root?.children?.push({ album }, { album }, { album: null });
    const html = await renderToString(<PostArtwork post={data} seed="seed" variant="stack" />);
    assert.deepEqual(sources(html).sort(), [
      '/img/u/posts/editor-1-220w.webp',
      'https://art.example/220x220.jpg',
    ]);
  });

  it('uses a fanned stack and shows the number of additional images', async () => {
    const html = await renderToString(
      <PostArtwork post={post(6)} seed="stack-seed" variant="stack" />
    );
    assert.equal(sources(html).length, 3);
    assert.match(html, />\+3</);
  });

  it('includes the original image in post artwork when it has no crops', async () => {
    const data = post(0);
    data.featuredMedia = [image('cover', [])];
    const html = await renderToString(<PostArtwork post={data} seed="seed" variant="collage" />);
    assert.deepEqual(sources(html), [
      'https://storage.googleapis.com/wonderboymusic/posts/cover.jpg',
    ]);
  });

  it('uses the widest crop of an upload that is too narrow for a tile', async () => {
    const data = post(0);
    data.featuredMedia = [image('narrow', [150])];
    const html = await renderToString(<PostArtwork post={data} seed="seed" variant="stack" />);
    assert.deepEqual(sources(html), ['/img/u/posts/narrow-150x0.webp']);
  });

  it('falls back to featured media when the editor has no images', async () => {
    const html = await renderToString(
      <PostArtwork post={post(0)} seed="fallback-seed" variant="collage" />
    );
    assert.equal(sources(html)[0], '/img/u/posts/featured-640x0.webp');
  });

  it('uses the tiles of uploads for small collage pictures, lazy-loads by default, and prioritizes when asked', async () => {
    const defaultHtml = await renderToString(
      <PostArtwork post={post(5)} seed="collage-seed" variant="collage" />
    );
    assert.ok(
      sources(defaultHtml).every((src) => src.startsWith('/img/u/') && src.endsWith('-220w.webp'))
    );
    assert.equal(defaultHtml.match(/loading="lazy"/g)?.length, 5);
    assert.doesNotMatch(defaultHtml, /fetchpriority=/);

    const priorityHtml = await renderToString(
      <PostArtwork post={post(3)} seed="collage-seed" variant="collage" priority lazy={false} />
    );
    const [lead, ...rest] = sources(priorityHtml);
    assert.ok(lead.startsWith('/img/u/') && lead.endsWith('-640x0.webp'));
    assert.ok(rest.every((src) => src.startsWith('/img/u/') && src.endsWith('-220w.webp')));
    assert.equal(priorityHtml.match(/fetchpriority="high"/g)?.length, 1);
    assert.doesNotMatch(priorityHtml, /loading="lazy"/);

    const [ofFive] = sources(
      await renderToString(
        <PostArtwork post={post(5)} seed="collage-seed" variant="collage" priority lazy={false} />
      )
    );
    assert.match(ofFive, /^\/img\/u\/posts\/editor-\d-440w\.webp$/);
  });
});
