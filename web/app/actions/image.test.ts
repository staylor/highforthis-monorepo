import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';
import sharp from 'sharp';

import { albumCoverPicture, artistArtworkPicture, videoPicture } from '#/ui/public/media.ts';

import { parseImagePath, renderOptimizedImage, UseOriginal } from './image.ts';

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
    assert.deepEqual(parseImagePath('/img/jpeg/440/2023/12/cover-640x640.webp'), {
      kind: 'u',
      width: 440,
      path: '2023/12/cover-640x640.webp',
      jpeg: true,
    });
  });

  it('accepts every picture of videos, artists and albums that pages ask for', () => {
    const thumbnails = [
      { url: 'https://i.ytimg.com/vi/nfwphs2wlBQ/mqdefault.jpg', width: 320 },
      { url: 'https://i.ytimg.com/vi/nfwphs2wlBQ/hqdefault.jpg', width: 480 },
      { url: 'https://i.ytimg.com/vi/nfwphs2wlBQ/sddefault.jpg', width: 640 },
      { url: 'https://i.ytimg.com/vi/nfwphs2wlBQ/maxresdefault.jpg', width: 1280 },
    ];
    const artwork = 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/64/cover.jpg';
    for (const { srcset } of [
      videoPicture(thumbnails, false, '100vw'),
      videoPicture(thumbnails, false, '100vw', 9 / 16),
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

  it('rejects disallowed hosts, widths, variants, traversal, and non-image paths', () => {
    for (const bad of [
      '/img/yt/short/sddefault/640.webp',
      '/img/yt/nfwphs2wlBQ/custom/640.webp',
      '/img/yt/nfwphs2wlBQ/sddefault/9999.webp',
      '/img/yt/nfwphs2wlBQ/sddefault/320.webp',
      '/img/yt/nfwphs2wlBQ/sddefault/0640.webp',
      '/img/yt/nfwphs2wlBQ/maxresdefault/400.webp',
      '/img/yt/nfwphs2wlBQ/upright/640.webp',
      '/img/am/evil.com/600/image/thumb/600x600bb.webp',
      '/img/am/is1-ssl/600/image/thumb/../600x600bb.webp',
      '/img/am/is1-ssl/600/other/600x600bb.webp',
      '/img/am/is1-ssl/777/image/thumb/777x777bb.webp',
      '/img/am/is1-ssl/064/image/thumb/a/064x064bb.webp',
      '/img/am/is1-ssl/64/image/thumb/a/064x064bb.webp',
      '/img/am/is1-ssl/64/image/thumb/a/2400x2400bb.webp',
      '/img/am/is1-ssl/64/image/thumb/a/64x6400bb.webp',
      '/img/am/is1-ssl/64/image/thumb/64x64bb/a.webp',
      '/img/u/640/../etc/passwd',
      '/img/u/640/2024/%2E%2E/cover.jpg',
      '/img/u/640/2024/03%2Fother/cover.jpg',
      '/img/u/640/2024/03/%00cover.jpg',
      '/img/u/640/2024/03/%zz.jpg',
      '/img/u/640/https://evil.example/a.jpg',
      '/img/u/777/2024/03/cover.jpg',
      '/img/u/0640/2024/03/cover.jpg',
      '/img/jpeg/777/2024/03/cover.webp',
      '/img/jpeg/640/2024/%2E%2E/cover.webp',
      '/img/other/640/foo.webp',
    ]) {
      assert.equal(parseImagePath(bad), null, bad);
    }
  });
});

describe('renderOptimizedImage', () => {
  it('preserves the frames and timing of animated uploads and their WebP crops', async (t) => {
    const frames = await Promise.all(
      ['#f00', '#0f0', '#00f'].map((background) =>
        sharp({ create: { width: 440, height: 300, channels: 3, background } })
          .png()
          .toBuffer()
      )
    );
    const delay = [100, 200, 300];
    const animated = sharp(frames, { join: { animated: true } });
    const gif = await animated.clone().gif({ delay }).toBuffer();
    const webp = await animated.webp({ delay }).toBuffer();
    t.mock.method(globalThis, 'fetch', async (url: string) => {
      const original = url.endsWith('.gif');
      return new Response(new Uint8Array(original ? gif : webp), {
        headers: { 'content-type': original ? 'image/gif' : 'image/webp' },
      });
    });

    for (const file of ['dance.gif', 'dance-440x300.webp']) {
      const target = parseImagePath(`/img/u/220/2026/12/${file}`)!;
      const result = await renderOptimizedImage(target);
      assert.ok(result);
      const meta = await sharp(result).metadata();
      assert.equal(meta.format, 'webp');
      assert.equal(meta.width, 220);
      assert.equal(meta.height, 150);
      assert.equal(meta.pages, 3);
      assert.deepEqual(meta.delay, delay);
    }
  });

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

  it("cuts an upright video from the middle of YouTube's widest picture", async (t) => {
    const makeFrame = async (width: number, height: number) => {
      const middle = {
        create: {
          width: Math.round((height * 9) / 16),
          height,
          channels: 3 as const,
          background: '#fff',
        },
      };
      return sharp({ create: { width, height, channels: 3, background: '#000' } })
        .composite([{ input: await sharp(middle).png().toBuffer() }])
        .png()
        .toBuffer();
    };
    const frames = {
      sddefault: await makeFrame(640, 480),
      hqdefault: await makeFrame(480, 360),
      mqdefault: await makeFrame(320, 180),
    };
    let fallback: keyof typeof frames = 'sddefault';
    t.mock.method(globalThis, 'fetch', async (url: string) =>
      url.includes(`/${fallback}.`)
        ? new Response(new Uint8Array(frames[fallback]), {
            headers: { 'content-type': 'image/png' },
          })
        : new Response('missing', { status: 404 })
    );
    // On smaller fallbacks, wider requests still keep the 5:9 crop instead of pulling in the sides
    for (const [variant, id, requested, expected] of [
      ['sddefault', 'nfwphs2wlBQ', 260, [260, 468]],
      ['sddefault', 'nfwphs2wlBQ', 320, [266, 480]],
      ['sddefault', 'nfwphs2wlBQ', 400, [266, 480]],
      ['hqdefault', 'nfwphs2wlBR', 260, [200, 360]],
      ['hqdefault', 'nfwphs2wlBR', 400, [200, 360]],
      ['mqdefault', 'nfwphs2wlBS', 400, [100, 180]],
    ] as const) {
      fallback = variant;
      const target = parseImagePath(`/img/yt/${id}/upright/${requested}.webp`)!;
      const picture = sharp((await renderOptimizedImage(target))!);
      const { width, height } = await picture.metadata();
      assert.deepEqual([width, height], expected, `${variant} ${requested}`);
      const { channels } = await picture.stats();
      assert.ok(
        channels.every(({ mean }) => mean > 250),
        `${variant} ${requested}`
      );
    }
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
    const target = parseImagePath('/img/u/640/2026/12/oversized.png')!;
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
      renderOptimizedImage(parseImagePath(`/img/u/640/2026/12/waiting-${at}.jpg`)!)
    );
    const video = parseImagePath('/img/yt/nfwphs2wlBQ/hqdefault/480.webp')!;
    await assert.rejects(renderOptimizedImage(video), (error: unknown) => {
      assert.ok(error instanceof UseOriginal);
      assert.equal(error.url, 'https://i.ytimg.com/vi/nfwphs2wlBQ/hqdefault.jpg');
      return true;
    });
    answer();
    await Promise.all(waiting);
    assert.equal(await renderOptimizedImage(video), null);
  });

  it('returns null for a missing file and rejects other upstream failures', async (t) => {
    const missing = parseImagePath('/img/u/300/2026/12/missing-test.jpg')!;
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
    await assert.rejects(renderOptimizedImage(parseImagePath('/img/u/300/2026/12/html-test.jpg')!));
  });
});
