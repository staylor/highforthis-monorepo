import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';
import sharp from 'sharp';

import { albumCoverPicture, artistArtworkPicture, videoPicture } from '#/ui/public/media.ts';

import {
  loadCrop,
  parseCropPath,
  parseImagePath,
  renderOptimizedImage,
  UseOriginal,
} from './image.ts';

describe('parseImagePath', () => {
  it('accepts allowlisted Apple Music and watch image paths', () => {
    assert.deepEqual(
      parseImagePath('/img/am/is1-ssl/600/image/thumb/Music115/v4/64/600x600bb.webp'),
      {
        kind: 'am',
        host: 'is1-ssl',
        width: 600,
        path: 'image/thumb/Music115/v4/64/600x600bb.webp',
      }
    );
    assert.deepEqual(parseImagePath('/img/jpeg/440/2023/12/cover-640x640.webp'), {
      kind: 'jpeg',
      width: 440,
      path: '2023/12/cover-640x640.webp',
    });
  });

  it('accepts every picture of artists and albums that pages ask for', () => {
    const artwork = 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/64/cover.jpg';
    for (const { srcset } of [
      artistArtworkPicture(`${artwork}/{w}x{h}bb.jpg`),
      albumCoverPicture(`${artwork}/600x600bb.jpg`),
    ]) {
      const sources = srcset!.split(', ').map((source) => source.split(' ')[0]);
      assert.ok(sources.length >= 3);
      for (const src of sources) {
        assert.match(src, /^\/img\//);
        assert.ok(parseImagePath(src), src);
      }
    }
  });

  it('rejects disallowed hosts, widths, traversal, and non-image paths', () => {
    for (const bad of [
      '/img/am/evil.com/600/image/thumb/600x600bb.webp',
      '/img/am/is1-ssl/600/image/thumb/../600x600bb.webp',
      '/img/am/is1-ssl/600/other/600x600bb.webp',
      '/img/am/is1-ssl/777/image/thumb/777x777bb.webp',
      '/img/am/is1-ssl/064/image/thumb/a/064x064bb.webp',
      '/img/am/is1-ssl/64/image/thumb/a/064x064bb.webp',
      '/img/am/is1-ssl/64/image/thumb/a/2400x2400bb.webp',
      '/img/am/is1-ssl/64/image/thumb/a/64x6400bb.webp',
      '/img/am/is1-ssl/64/image/thumb/64x64bb/a.webp',
      '/img/jpeg/640/../etc/passwd',
      '/img/jpeg/640/2024/%2E%2E/cover.jpg',
      '/img/jpeg/640/2024/03%2Fother/cover.jpg',
      '/img/jpeg/640/2024/03/%00cover.jpg',
      '/img/jpeg/640/2024/03/%zz.jpg',
      '/img/jpeg/640/https://evil.example/a.jpg',
      '/img/jpeg/777/2024/03/cover.jpg',
      '/img/jpeg/0640/2024/03/cover.jpg',
      '/img/other/640/foo.webp',
    ]) {
      assert.equal(parseImagePath(bad), null, bad);
    }
  });
});

describe('parseCropPath', () => {
  it('takes WebP and AVIF files under the uploads alone', () => {
    assert.equal(parseCropPath('/img/u/2024/03/a-640x0.webp'), '2024/03/a-640x0.webp');
    assert.equal(parseCropPath('/img/u/2024/03/a-640x0.avif'), '2024/03/a-640x0.avif');
    assert.equal(parseCropPath('/img/u/2024/03/a-640x0.WEBP'), '2024/03/a-640x0.WEBP');
    assert.equal(parseCropPath('/img/u/2024/03/a-640x0.AVIF'), '2024/03/a-640x0.AVIF');
    for (const shape of ['wide-1.78', 'upright']) {
      const posterPath = `posters/v1/nfwphs2wlBQ/${shape}/maxresdefault-1797531467`;
      const { src, srcset } = videoPicture({ posterPath, thumbnails: [] });
      for (const poster of [src!, ...srcset!.split(', ').map((source) => source.split(' ')[0])]) {
        assert.ok(parseCropPath(poster)?.startsWith(`${posterPath}/`), poster);
      }
    }
    for (const bad of [
      '/img/u/2024/03/a.jpg',
      '/img/u/2024/03/episode.mp3',
      '/img/u/../secret.webp',
      '/img/u/2024/%2E%2E/a.webp',
      '/img/u/2024/03%2Fother/a.webp',
      '/img/u/https://evil.example/a.webp',
      '/img/jpeg/440/2024/03/a.webp',
    ]) {
      assert.equal(parseCropPath(bad), null, bad);
    }
  });
});

describe('loadCrop', () => {
  it('buffers four crops at a time and shares a queued download', async (t) => {
    const finish = Promise.withResolvers<void>();
    const fetched = t.mock.method(globalThis, 'fetch', async () => {
      const body = new ReadableStream({
        async start(controller) {
          await finish.promise;
          controller.enqueue(new Uint8Array([1]));
          controller.close();
        },
      });
      return new Response(body, { headers: { 'content-type': 'image/webp' } });
    });
    const paths = Array.from({ length: 6 }, (_, index) => `2026/12/queued-${index}-640x0.webp`);
    const pictures = [...paths, paths[5]].map(loadCrop);
    // The headers have arrived, but every body is still being read.
    await new Promise((resolve) => setImmediate(resolve));
    const started = fetched.mock.calls.length;
    finish.resolve();
    const results = await Promise.all(pictures);
    assert.equal(started, 4);
    assert.equal(fetched.mock.calls.length, paths.length);
    assert.ok(results.every((picture) => picture?.bytes.byteLength === 1));
  });

  it('caches stored WebP and AVIF crops and normalizes their content type', async (t) => {
    let fetches = 0;
    const bytes = new Uint8Array([1, 2, 3, 4]);
    t.mock.method(globalThis, 'fetch', async () => {
      fetches++;
      return new Response(bytes, { headers: { 'content-type': 'image/webp; charset=binary' } });
    });
    const first = await loadCrop('2026/12/crop-cache-check-640x0.webp');
    assert.equal(first?.type, 'image/webp');
    assert.deepEqual(new Uint8Array(first!.bytes), bytes);
    const second = await loadCrop('2026/12/crop-cache-check-640x0.webp');
    assert.deepEqual(second, first);
    assert.equal(fetches, 1);
  });

  it('rejects non-WebP/AVIF responses such as SVG', async (t) => {
    for (const contentType of ['image/svg+xml', 'image/jpeg', 'text/html']) {
      t.mock.method(
        globalThis,
        'fetch',
        async () => new Response('<svg/>', { headers: { 'content-type': contentType } })
      );
      await assert.rejects(
        loadCrop(`2026/12/bad-type-${contentType.replaceAll('/', '-')}-640x0.webp`)
      );
    }
  });

  it('redirects oversized crops to the bucket and cancels the stream', async (t) => {
    let cancelled = false;
    let sent = 0;
    const chunk = new Uint8Array(1024 * 1024);
    const body = new ReadableStream({
      pull(controller) {
        if (++sent <= 14) controller.enqueue(chunk);
        else controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(body, { headers: { 'content-type': 'image/webp' } })
    );
    await assert.rejects(loadCrop('2026/12/oversized-crop-640x0.webp'), UseOriginal);
    assert.equal(cancelled, true);
  });
});

describe('renderOptimizedImage', () => {
  it('fetches, resizes, and caches identical requests', async (t) => {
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

    const target = parseImagePath('/img/jpeg/220/2026/12/test-image-cache-check.png')!;
    const first = await renderOptimizedImage(target);
    assert.ok(first);
    const meta = await sharp(first).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.equal(meta.width, 220);
    assert.equal(fetches, 1);

    const second = await renderOptimizedImage(target);
    assert.deepEqual(second, first);
    assert.equal(fetches, 1);
  });

  it('stops reading an oversized stream without a Content-Length header', async (t) => {
    let cancelled = false;
    let sent = 0;
    const chunk = new Uint8Array(1024 * 1024);
    const body = new ReadableStream({
      pull(controller) {
        if (++sent <= 14) controller.enqueue(chunk);
        else controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(body, { headers: { 'content-type': 'image/png' } })
    );
    const target = parseImagePath('/img/jpeg/640/2026/12/oversized.png')!;
    await assert.rejects(renderOptimizedImage(target), UseOriginal);
    assert.equal(cancelled, true);
  });

  it('gives a picture up to its original when too many are waiting', async (t) => {
    const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
    t.mock.method(globalThis, 'fetch', async () => {
      await answered;
      return new Response('missing', { status: 404 });
    });
    const waiting = Array.from({ length: 110 }, (_, at) =>
      renderOptimizedImage(parseImagePath(`/img/jpeg/640/2026/12/waiting-${at}.jpg`)!)
    );
    const artwork = parseImagePath('/img/am/is1-ssl/300/image/thumb/busy/300x300bb.webp')!;
    await assert.rejects(renderOptimizedImage(artwork), (error: unknown) => {
      assert.ok(error instanceof UseOriginal);
      assert.equal(error.url, 'https://is1-ssl.mzstatic.com/image/thumb/busy/300x300bb.webp');
      return true;
    });
    answer();
    await Promise.all(waiting);
    assert.equal(await renderOptimizedImage(artwork), null);
  });

  it('returns null for a missing file and rejects other upstream failures', async (t) => {
    const missing = parseImagePath('/img/jpeg/300/2026/12/missing-test.jpg')!;
    const artwork = parseImagePath('/img/am/is1-ssl/300/image/thumb/a/300x300bb.webp')!;
    t.mock.method(globalThis, 'fetch', async () => new Response('missing', { status: 404 }));
    assert.equal(await renderOptimizedImage(missing), null);
    assert.equal(await renderOptimizedImage(artwork), null);

    // The media bucket's answer for a missing file, which from Apple is a refusal
    t.mock.method(globalThis, 'fetch', async () => new Response('denied', { status: 403 }));
    assert.equal(await renderOptimizedImage(missing), null);
    await assert.rejects(renderOptimizedImage(artwork), /403/);

    t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response('<html>not image</html>', { headers: { 'content-type': 'text/html' } })
    );
    await assert.rejects(
      renderOptimizedImage(parseImagePath('/img/jpeg/300/2026/12/html-test.jpg')!)
    );
  });
});
