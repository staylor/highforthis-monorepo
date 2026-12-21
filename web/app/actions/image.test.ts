import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';
import sharp from 'sharp';

import { parseImagePath, renderOptimizedImage } from './image.ts';

describe('parseImagePath', () => {
  it('accepts allowlisted YouTube, Apple Music, and upload image paths', () => {
    assert.deepEqual(parseImagePath('/img/yt/nfwphs2wlBQ/sddefault/640.webp'), {
      kind: 'yt',
      id: 'nfwphs2wlBQ',
      variant: 'sddefault',
      width: 640,
    });
    assert.deepEqual(
      parseImagePath('/img/am/is1-ssl/600/image/thumb/Music115/v4/64/600x600bb.webp'),
      {
        kind: 'am',
        host: 'is1-ssl',
        width: 600,
        path: 'image/thumb/Music115/v4/64/600x600bb.webp',
      }
    );
    assert.deepEqual(parseImagePath('/img/u/220/2024/03/cover-300.jpg'), {
      kind: 'u',
      width: 220,
      path: '2024/03/cover-300.jpg',
    });
  });

  it('rejects disallowed hosts, widths, variants, traversal, and non-image paths', () => {
    for (const bad of [
      '/img/yt/short/sddefault/640.webp',
      '/img/yt/nfwphs2wlBQ/custom/640.webp',
      '/img/yt/nfwphs2wlBQ/sddefault/9999.webp',
      '/img/am/evil.com/600/image/thumb/a.webp',
      '/img/am/is1-ssl/600/image/thumb/../secret.webp',
      '/img/am/is1-ssl/600/other/path.webp',
      '/img/am/is1-ssl/777/image/thumb/a.webp',
      '/img/u/640/../etc/passwd',
      '/img/u/640/https://evil.example/a.jpg',
      '/img/u/777/2024/03/cover.jpg',
      '/img/other/640/foo.webp',
    ]) {
      assert.equal(parseImagePath(bad), null, bad);
    }
  });
});

describe('renderOptimizedImage', () => {
  it('fetches, resizes to WebP, and caches identical requests', async (t) => {
    const png = await sharp({
      create: { width: 800, height: 600, channels: 3, background: { r: 229, g: 0, b: 130 } },
    })
      .png()
      .toBuffer();

    let fetches = 0;
    t.mock.method(globalThis, 'fetch', async () => {
      fetches++;
      return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
    });

    const target = parseImagePath('/img/u/220/2026/12/test-image-cache-check.png')!;
    const first = await renderOptimizedImage(target);
    assert.ok(first);
    assert.equal(new TextDecoder().decode(first.subarray(8, 12)), 'WEBP');
    const meta = await sharp(first).metadata();
    assert.equal(meta.width, 220);
    assert.equal(fetches, 1);

    const second = await renderOptimizedImage(target);
    assert.deepEqual(second, first);
    assert.equal(fetches, 1);
  });

  it('returns null on 404 and rejects non-image upstream responses', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response('missing', { status: 404 }));
    assert.equal(
      await renderOptimizedImage(parseImagePath('/img/u/300/2026/12/missing-test.jpg')!),
      null
    );

    t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response('<html>not image</html>', { headers: { 'content-type': 'text/html' } })
    );
    await assert.rejects(renderOptimizedImage(parseImagePath('/img/u/300/2026/12/html-test.jpg')!));
  });
});
