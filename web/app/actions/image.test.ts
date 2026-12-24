import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { videoPicture } from '#/ui/public/media.ts';

import {
  loadShowsMap,
  MAX_WAIT_MS,
  parseArtworkPath,
  parseCropPath,
  parseWatchPath,
  pictureLoader,
  SHOWS_MAP_MAX_AGE,
  UseOriginal,
} from './image.ts';

const loadCrop = (path: string) => pictureLoader(`/img/u/${path}`)!();

describe('parseWatchPath', () => {
  it('takes the JPEG beside a crop that the watch app asks for', () => {
    // As GraphQL names it (graphql/src/uploads/webpCrops.ts)
    assert.equal(
      parseWatchPath('/img/jpeg/440/2023/12/cover-640x0.webp'),
      '2023/12/cover-640x0-440w.jpg'
    );
    assert.equal(
      parseWatchPath('/img/jpeg/440/2023/12/cover-300x300.avif'),
      '2023/12/cover-300x300-440w.jpg'
    );
    for (const bad of [
      '/img/jpeg/440/../etc/passwd.webp',
      '/img/jpeg/440/2024/%2E%2E/cover.webp',
      '/img/jpeg/440/2024/03%2Fother/cover.webp',
      '/img/jpeg/440/2024/03/%00cover.webp',
      '/img/jpeg/440/2024/03/%zz.webp',
      '/img/jpeg/440/https://evil.example/a.webp',
      '/img/jpeg/440/2024/03/cover.jpg',
      '/img/jpeg/640/2024/03/cover.webp',
      '/img/jpeg/0440/2024/03/cover.webp',
      '/img/other/440/foo.webp',
    ]) {
      assert.equal(parseWatchPath(bad), null, bad);
    }
  });
});

describe('parseArtworkPath', () => {
  it("takes Apple Music's pictures alone, at the sizes pages ask for", () => {
    assert.equal(
      parseArtworkPath('/img/am/is1-ssl/image/thumb/Music115/v4/64/cover.jpg/600x600bb.webp'),
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/64/cover.jpg/600x600bb.webp'
    );
    for (const bad of [
      '/img/am/evil.com/image/thumb/600x600bb.webp',
      '/img/am/is1-ssl/image/thumb/../600x600bb.webp',
      '/img/am/is1-ssl/other/600x600bb.webp',
      '/img/am/is1-ssl/image/thumb/777x777bb.webp',
      '/img/am/is1-ssl/image/thumb/a/064x064bb.webp',
      '/img/am/is1-ssl/image/thumb/a/64x6400bb.webp',
      '/img/am/is1-ssl/image/thumb/64x64bb/a.webp',
      '/img/am/is1-ssl/image/thumb/a/64x64bb.jpg',
    ]) {
      assert.equal(parseArtworkPath(bad), null, bad);
    }
  });

  it('sends what Apple sent, without changing it', async (t) => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const fetched = t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(bytes, { headers: { 'content-type': 'image/webp' } })
    );
    const picture = await pictureLoader('/img/am/is1-ssl/image/thumb/sent/300x300bb.webp')!();
    assert.deepEqual(new Uint8Array(picture!.bytes), bytes);
    assert.equal(picture!.type, 'image/webp');
    assert.equal(
      fetched.mock.calls[0].arguments[0],
      'https://is1-ssl.mzstatic.com/image/thumb/sent/300x300bb.webp'
    );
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

describe('stored pictures', () => {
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

  it('gives a picture up to its original when too many are waiting', async (t) => {
    const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
    t.mock.method(globalThis, 'fetch', async () => {
      await answered;
      return new Response('missing', { status: 404 });
    });
    const waiting = Array.from({ length: 110 }, (_, at) => loadCrop(`2026/12/waiting-${at}.webp`));
    await assert.rejects(loadCrop('2026/12/busy.webp'), (error: unknown) => {
      assert.ok(error instanceof UseOriginal);
      assert.equal(error.url, 'https://storage.googleapis.com/wonderboymusic/2026/12/busy.webp');
      return true;
    });
    answer();
    await Promise.all(waiting);
    assert.equal(await loadCrop('2026/12/busy.webp'), null);
  });

  it('gives a picture up to its original when its turn is too long coming', async (t) => {
    const timers = t.useFakeTimers();
    const { promise: answered, resolve: answer } = Promise.withResolvers<void>();
    const fetched = t.mock.method(globalThis, 'fetch', async () => {
      await answered;
      return new Response('missing', { status: 404 });
    });
    const loading = Array.from({ length: 4 }, (_, at) => loadCrop(`2026/12/stalled-${at}.webp`));
    const late = assert.rejects(loadCrop('2026/12/late.webp'), (error: unknown) => {
      assert.ok(error instanceof UseOriginal);
      assert.equal(error.url, 'https://storage.googleapis.com/wonderboymusic/2026/12/late.webp');
      return true;
    });
    timers.advance(MAX_WAIT_MS);
    await late;
    assert.equal(fetched.mock.calls.length, 4);

    // It's loaded the next time it's asked for, once the bucket answers again
    answer();
    await Promise.all(loading);
    assert.equal(await loadCrop('2026/12/late.webp'), null);
    assert.equal(fetched.mock.calls.length, 5);
  });

  it('are null when missing, and reject when the bucket fails', async (t) => {
    // The bucket can't be listed, so it answers 403 for a file it doesn't have
    for (const status of [404, 403]) {
      t.mock.method(globalThis, 'fetch', async () => new Response('missing', { status }));
      assert.equal(await loadCrop('2026/12/missing-test.webp'), null);
    }
    t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 503 }));
    await assert.rejects(loadCrop('2026/12/down-test.webp'), /503/);
  });
});

describe('loadShowsMap', () => {
  it('keeps a picture for a few minutes, as the next map is saved over it', async (t) => {
    const timers = t.useFakeTimers();
    let map = 1;
    const fetched = t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(new Uint8Array([map]), { headers: { 'content-type': 'image/avif' } })
    );
    const drawn = async () => (await loadShowsMap('phone', 'dark'))?.bytes[0];
    assert.equal(await drawn(), 1);
    map = 2;
    assert.equal(await drawn(), 1);
    timers.advance(SHOWS_MAP_MAX_AGE * 1000);
    assert.equal(await drawn(), 2);
    assert.deepEqual(
      fetched.mock.calls.map((call) => call.arguments[0]),
      Array(2).fill('https://storage.googleapis.com/wonderboymusic/maps/shows/phone/dark.avif')
    );
  });
});
