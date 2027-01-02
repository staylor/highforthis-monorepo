import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import { fontHrefs, scriptEntry, stylesheetHrefs } from '#/assets.ts';
import { testSecret, testSession } from '#/lib/admin/session.fixtures.ts';
import { graphqlHost } from '#/lib/graphql.ts';
import { mapLibrary, mapLibraryFiles } from '#/lib/maplibre-bundle.ts';
import { openObserveScript } from '#/lib/openobserve-bundle.ts';
import { compressVendorFiles } from '#/middleware/app.ts';
import { router } from '#/router.ts';
import { routes } from '#/routes.ts';

const origin = 'http://localhost';

/**
 * Stand-in for the GraphQL server. The GraphQL client goes through global fetch, so one stub
 * covers every query.
 */
function stubGraphQL(t: TestContext, handlers: Record<string, (body: any) => unknown>) {
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin === origin) {
      return realFetch(input, init);
    }
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const key = url.pathname === '/graphql' ? `graphql:${body?.operationName}` : url.pathname;
    const handler = handlers[key];
    if (!handler) {
      return Response.json({ errors: [{ message: `unstubbed ${key}` }] }, { status: 500 });
    }
    const result = handler(body);
    return result instanceof Response ? result : Response.json(result);
  });
}

/** Waits out a query the request may have started without awaiting it. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('root controller', () => {
  it('GET /health responds without touching GraphQL', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
    const response = await router.fetch(new URL(routes.health.href(), origin));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
    await settle();
    assert.equal(fetch.mock.calls.length, 0);
  });

  it('serves /.well-known/apple-app-site-association for Universal Links without touching GraphQL', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
    const response = await router.fetch(new URL(routes.appleAppSiteAssociation.href(), origin));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^application\/json/);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=3600');
    const aasa = await response.json();
    const [detail] = aasa.applinks.details;
    assert.deepEqual(detail.appIDs, ['LQR2VDPY65.com.scottctaylor.HighForThis']);
    // As Apple matches a path: `*` is any run of characters and `?` any one
    interface Component {
      '/': string;
      '?'?: Record<string, string>;
      exclude?: boolean;
    }
    const matches = (pattern: string, value: string) => {
      const literal = pattern.replace(/[.+^$(){}|[\]\\]/g, '\\$&');
      return new RegExp(`^${literal.replaceAll('?', '.').replaceAll('*', '.*')}$`).test(value);
    };
    // The first that matches decides
    const opensTheApp = (address: string) => {
      const { pathname, searchParams } = new URL(address, 'https://highforthis.com');
      const match = (detail.components as Component[]).find(
        (component) =>
          matches(component['/'], pathname) &&
          Object.entries(component['?'] ?? {}).every(([name, pattern]) =>
            matches(pattern, searchParams.get(name) ?? '')
          )
      );
      return match !== undefined && !match.exclude;
    };
    // The pages the apps have a screen for, in every language
    for (const path of [
      '/',
      '/es',
      '/fr/',
      '/shows',
      '/shows/list',
      '/shows/history/2025',
      '/shows/stats/artist',
      '/fr/shows/show-2025-0',
      '/artist/sample-artist',
      '/es/venue/sample-hall',
      '/posts',
      '/fr/post/post-0',
      '/podcast',
      '/es/podcast/podcast-0',
      '/videos',
      '/fr/videos/2025',
      '/places',
      '/places?cuisine=pizza',
      '/places/eats',
      '/es/places/drinks',
      '/pt/shows/history/2025',
    ]) {
      assert.ok(opensTheApp(path), `${path} opens the app`);
    }
    // The calendar, the map and one video's page, which the apps have no screen for, and what isn't a page
    for (const path of [
      '/shows/calendar',
      '/shows/calendar/2030/06',
      '/fr/shows/calendar/2030/06',
      '/shows/map',
      '/es/shows/map',
      '/pt/shows/map',
      '/places/map',
      '/places?place=slice',
      '/es/places?place=slice',
      '/fr/places/eats/pizza',
      '/video/live-set',
      '/es/video/live-set',
      '/admin',
      '/admin/post/1',
      '/login',
      '/graphql',
      '/podcast.xml',
      '/sitemap.xml',
      '/og/en/posts.png',
      '/manifest.webmanifest',
      '/es/manifest.webmanifest',
      '/.well-known/assetlinks.json',
      '/tour-dates',
      '/de/shows',
    ]) {
      assert.ok(!opensTheApp(path), `${path} stays in the browser`);
    }
    await settle();
    assert.equal(fetch.mock.calls.length, 0);
  });

  it('serves /.well-known/assetlinks.json for Android App Links without touching GraphQL', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.ANDROID_SHA256_CERT_FINGERPRINTS;
    t.mock.property(process, 'env', env);

    const unconfigured = await router.fetch(new URL(routes.assetLinks.href(), origin));
    assert.equal(unconfigured.status, 200);
    assert.match(unconfigured.headers.get('content-type') ?? '', /^application\/json/);
    assert.equal(unconfigured.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await unconfigured.json(), []);

    const fp1 =
      '14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5';
    const fp2LowerHex = 'aa'.repeat(32);
    const fp2Normalized = Array.from({ length: 32 }, () => 'AA').join(':');
    env.ANDROID_SHA256_CERT_FINGERPRINTS = `${fp1}, ${fp2LowerHex} ${fp1} invalid-token`;
    const configured = await router.fetch(new URL(routes.assetLinks.href(), origin));
    assert.equal(configured.status, 200);
    assert.equal(configured.headers.get('cache-control'), 'public, max-age=3600');
    assert.deepEqual(await configured.json(), [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.highforthis',
          sha256_cert_fingerprints: [fp1, fp2Normalized],
        },
      },
    ]);
    await settle();
    assert.equal(fetch.mock.calls.length, 0);
  });

  it('serves browser modules without touching GraphQL', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
    const response = await router.fetch(
      new URL(routes.assets.href({ path: 'app/routes.ts' }), origin)
    );
    assert.equal(response.status, 200);
    await response.text();
    await settle();
    assert.equal(fetch.mock.calls.length, 0);
  });

  it('reports where the time went in Server-Timing', async () => {
    const response = await router.fetch(new URL(routes.health.href(), origin));
    assert.equal(response.status, 200);
    const timing = response.headers.get('server-timing') ?? '';
    for (const name of ['compression', 'static', 'render', 'route', 'total']) {
      assert.match(timing, new RegExp(`\\b${name};dur=\\d+\\.\\d{2}\\b`), name);
    }
  });

  it('keeps Server-Timing for signed-in admins in production', async (t) => {
    t.mock.property(process, 'env', {
      ...process.env,
      NODE_ENV: 'production',
      TOKEN_SECRET: testSecret,
    });
    const health = (cookie?: string) =>
      router.fetch(
        new Request(new URL(routes.health.href(), origin), { headers: cookie ? { cookie } : {} })
      );
    assert.equal((await health()).headers.get('server-timing'), null);
    assert.equal((await health('__session=forged')).headers.get('server-timing'), null);
    assert.match((await health(testSession)).headers.get('server-timing') ?? '', /total;dur=/);
  });

  it('sends the security headers, and HSTS over HTTPS', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: {} }));
    const response = await router.fetch(new URL(routes.health.href(), origin));
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(response.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(
      response.headers.get('permissions-policy'),
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );
    assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'self'/);
    assert.equal(response.headers.get('strict-transport-security'), null, 'not over HTTP');

    const secure = await router.fetch(new URL(routes.health.href(), 'https://localhost'));
    assert.equal(secure.headers.get('strict-transport-security'), 'max-age=31536000');

    // Proxied responses too, whose headers can't be changed in place
    const proxied = await router.fetch(new URL('/graphql', origin));
    assert.equal(proxied.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(fetch.mock.calls.length, 1);
  });

  it("lets a page's scripts come only from this site, or carry the response's nonce", async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }), 'graphql:Shows': () => ({ data: {} }) });
    const nonces: string[] = [];
    // A public page, and one of the admin's
    for (const path of [routes.shows.index.href(), routes.login.index.href({})]) {
      const response = await router.fetch(new URL(path, origin));
      const policy = response.headers.get('content-security-policy') ?? '';
      const nonce = /script-src 'self' 'nonce-([^']+)' blob:/.exec(policy)?.[1];
      assert.ok(nonce, `${path}: ${policy}`);
      assert.match(policy, /frame-ancestors 'self'; base-uri 'self'; object-src 'none'/);
      assert.match(policy, /worker-src 'self'(;|$)/);
      nonces.push(nonce);

      // Every script the page runs has the nonce: its own inline ones, the import map and the
      // entry module. The data for hydration isn't a script that runs.
      const html = await response.text();
      const scripts = Array.from(
        html.matchAll(/<script\b([^>]*)>/g),
        ([, attributes]) => attributes
      ).filter((attributes) => !attributes.includes('application/json'));
      assert.ok(scripts.length >= 3, `${path}: ${scripts.length} scripts`);
      for (const attributes of scripts) {
        assert.ok(attributes.includes(`nonce="${nonce}"`), `${path}: <script${attributes}>`);
      }
    }
    assert.notEqual(nonces[0], nonces[1], 'each response has its own');
  });

  it('no longer fetches whatever URL /oembed is given', async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }) });
    const response = await router.fetch(
      new URL('/oembed?provider=http://127.0.0.1:9/&url=x', origin)
    );
    assert.equal(response.status, 404);
  });

  it("renders the error page when an action fails, without the error's message", async (t) => {
    // The feed can't be built without its settings, so the action throws
    stubGraphQL(t, {
      'graphql:App': () => ({ data: {} }),
      'graphql:PodcastFeed': () => ({ data: {} }),
    });
    const response = await router.fetch(new URL(routes.podcastFeed.href(), origin));
    assert.equal(response.status, 500);
    assert.match(response.headers.get('content-type') ?? '', /text\/html/);
    const html = await response.text();
    assert.match(html, /Something went wrong\. Try again in a moment\./);
    assert.match(html, /<title>Error »/);
    assert.doesNotMatch(html, /TypeError|Cannot read/);
    // Under the site's name, with links to try the page again and to leave it
    assert.match(html, /<a [^>]*href="\/podcast\.xml"[^>]*>Try Again<\/a>/);
    assert.match(html, /<a [^>]*href="\/"[^>]*>Go Home →<\/a>/);
    assert.doesNotMatch(html, /<footer/);
  });

  it("rejects scanners' probes before routing", async () => {
    const response = await router.fetch(new URL('/.git/config', origin));
    assert.equal(response.status, 403);
  });

  it('renders the 404 page for unknown paths', async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }) });
    const response = await router.fetch(new URL('/no/such/page', origin));
    assert.equal(response.status, 404);
    const html = await response.text();
    assert.match(html, /Yikes! Not Found!/);
    // In the site's frame, so there's somewhere to go from it: the navigation, home, the shows
    assert.match(html, /<nav[^>]*>.*<a [^>]*href="\/videos"[^>]*>Videos<\/a>/s);
    assert.match(html, /<a [^>]*href="\/"[^>]*>Go Home →<\/a>/);
    assert.match(html, /<a [^>]*href="\/shows"[^>]*>All Shows →<\/a>/);
    assert.match(html, /<footer/);
  });

  it("renders the 404 page for a podcast, a show or stats that don't exist", async (t) => {
    stubGraphQL(t, {
      'graphql:App': () => ({ data: {} }),
      'graphql:Podcast': () => ({ data: { podcast: null } }),
      'graphql:Show': () => ({ data: { show: null } }),
    });
    for (const path of ['/podcast/nope', '/shows/nope', '/shows/stats/nope']) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 404, path);
      assert.match(await response.text(), /Yikes! Not Found!/, path);
    }
  });

  it('answers 500, not an empty page or a 404, while GraphQL is unreachable', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const paths = [
      routes.home.href(),
      routes.posts.href(),
      routes.post.href({ slug: 'a-post' }),
      routes.artist.href({ slug: 'wilco' }),
      routes.venue.href({ slug: 'ryman' }),
      routes.videos.href(),
      routes.video.href({ slug: 'a-video' }),
      routes.shows.index.href(),
      routes.shows.history.href(),
      routes.shows.stats.href({ entity: 'artist' }),
      routes.shows.show.href({ id: 's1' }),
      routes.podcast.index.href(),
      routes.podcast.show.href({ id: 'p1' }),
      routes.podcastFeed.href(),
      `${routes.search.href()}?q=wilco`,
    ];
    for (const path of paths) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 500, path);
      assert.match(await response.text(), /Something went wrong\. Try again in a moment\./, path);
    }
    // A page that asks GraphQL for nothing of its own renders without the site's settings
    assert.equal((await router.fetch(new URL('/no/such/page', origin))).status, 404);
  });

  it("renders the 404 page for a page of results GraphQL says can't exist", async (t) => {
    stubGraphQL(t, {
      'graphql:App': () => ({ data: {} }),
      'graphql:Videos': () =>
        Response.json(
          {
            errors: [{ message: 'Invalid cursor', extensions: { code: 'BAD_USER_INPUT' } }],
            data: null,
          },
          { status: 400 }
        ),
    });
    const response = await router.fetch(new URL('/videos?after=nonsense', origin));
    assert.equal(response.status, 404);
    assert.match(await response.text(), /Yikes! Not Found!/);
  });

  it("renders the 404 page for a year that isn't one, without asking GraphQL for it", async (t) => {
    // A query for the page would answer 500, since only the App query is stubbed
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }) });
    for (const path of ['/videos/abc', '/videos/2024abc', '/shows/history/20x4']) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 404, path);
      assert.match(await response.text(), /Yikes! Not Found!/, path);
    }
  });
});

describe('the OpenObserve SDK bundle', () => {
  const rumBase = openObserveScript.slice(0, openObserveScript.lastIndexOf('/'));

  it('is served as JavaScript that can be cached for good', async () => {
    const response = await router.fetch(new URL(openObserveScript, origin));
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') ?? '', /^text\/javascript/);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  });

  it('is all that is served from the package', async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }) });
    for (const path of [`${rumBase}/package.json`, `${rumBase}/../browser-rum-slim/package.json`]) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 404, path);
    }
  });
});

describe('the map library', () => {
  it('serves MapLibre, its worker and its styles, for good', async () => {
    assert.ok(mapLibraryFiles.has(mapLibrary.script));
    assert.ok(mapLibraryFiles.has(mapLibrary.stylesheet));
    // The library starts its worker from the file beside it
    assert.ok(mapLibraryFiles.has(mapLibrary.script.replace(/\.mjs$/, '-worker.mjs')));
    for (const path of mapLibraryFiles.keys()) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 200, path);
      assert.match(
        response.headers.get('content-type') ?? '',
        path.endsWith('.css') ? /^text\/css/ : /^text\/javascript/
      );
      assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    }
  });

  it('has its files compressed ahead for a browser that takes Brotli', async () => {
    // A Brotli request arriving while startup compression is still running waits for it
    const warming = compressVendorFiles();
    const request = (init?: RequestInit) =>
      router.fetch(new Request(new URL(mapLibrary.stylesheet, origin), init));
    const css = await (await request()).text();

    const accepting = { 'accept-encoding': 'gzip, deflate, br, zstd' };
    const small = await request({ headers: accepting });
    await warming;
    assert.equal(small.headers.get('content-encoding'), 'br');
    assert.match(small.headers.get('vary') ?? '', /accept-encoding/i);
    assert.match(small.headers.get('content-type') ?? '', /^text\/css/);
    const bytes = Buffer.from(await small.arrayBuffer());
    assert.equal(small.headers.get('content-length'), String(bytes.byteLength));
    assert.equal(brotliDecompressSync(bytes).toString(), css);

    const head = await request({ method: 'HEAD', headers: accepting });
    assert.equal(head.headers.get('content-length'), String(bytes.byteLength));
    assert.equal(await head.text(), '');

    const etag = small.headers.get('etag')!;
    const again = await request({ headers: { ...accepting, 'if-none-match': etag } });
    assert.equal(again.status, 304);
    assert.match(again.headers.get('vary') ?? '', /accept-encoding/i);

    const gzip = await request({ headers: { 'accept-encoding': 'gzip' } });
    assert.equal(gzip.headers.get('content-encoding'), 'gzip');
    assert.equal(gunzipSync(Buffer.from(await gzip.arrayBuffer())).toString(), css);

    const prefersGzip = await request({ headers: { 'accept-encoding': 'gzip;q=1, br;q=0.5' } });
    assert.equal(prefersGzip.headers.get('content-encoding'), 'gzip');
  });

  it('serves nothing else from its package', async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }) });
    const path = mapLibrary.script.replace('maplibre-gl.mjs', 'maplibre-gl-dev.mjs');
    assert.equal((await router.fetch(new URL(path, origin))).status, 404);
  });
});

describe('self-hosted fonts', () => {
  it('serves every font referenced by base.css from the asset server', async () => {
    const cssResponse = await router.fetch(new URL(stylesheetHrefs.site[0], origin));
    assert.equal(cssResponse.status, 200);
    const css = await cssResponse.text();
    const urls = [...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map(([, url]) => url);
    assert.equal(urls.length, 6);
    assert.ok(urls.includes(fontHrefs.body));
    assert.ok(urls.includes(fontHrefs.title));
    for (const fontUrl of urls) {
      const response = await router.fetch(new URL(fontUrl, origin));
      assert.equal(response.status, 200, fontUrl);
      assert.equal(response.headers.get('content-type'), 'font/woff2', fontUrl);
    }
  });
});

describe('admin', () => {
  it('forwards passkey sign-in to GraphQL, and signs out', async (t) => {
    const forwarded: string[] = [];
    const realFetch = globalThis.fetch;
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin === origin) {
        return realFetch(input, init);
      }
      forwarded.push(url.pathname);
      return Response.json({ challengeId: 'c1' });
    });
    const options = await router.fetch(
      new Request(new URL('/auth/passkeys/authenticate/options', origin), { method: 'POST' })
    );
    assert.deepEqual(await options.json(), { challengeId: 'c1' });
    assert.deepEqual(forwarded, ['/auth/passkeys/authenticate/options']);
  });

  it('gives a signed-in admin the public page a visitor gets', async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }), 'graphql:Home': () => ({ data: {} }) });
    process.env.TOKEN_SECRET = testSecret;
    const home = async (cookie?: string) => {
      const request = new Request(new URL('/', origin), { headers: cookie ? { cookie } : {} });
      return (await router.fetch(request)).text();
    };
    // The client entries a page hydrates, by name
    const entries = (html: string) =>
      Array.from(html.matchAll(/"exportName":"(\w+)"/g), ([, name]) => name);
    try {
      // Live refresh pointed an admin's browser at GraphQL's /sse, which GraphQL stopped serving.
      // Browsers reach GraphQL only through this server, so no page names its host.
      const admin = await home(testSession);
      assert.deepEqual(entries(admin), entries(await home()));
      assert.ok(!admin.includes(graphqlHost), `the page names GraphQL's host, ${graphqlHost}`);
    } finally {
      delete process.env.TOKEN_SECRET;
    }
  });

  it("lets a click reuse a prefetched page, but not a signed-in admin's", async (t) => {
    stubGraphQL(t, { 'graphql:App': () => ({ data: {} }), 'graphql:Shows': () => ({ data: {} }) });
    process.env.TOKEN_SECRET = testSecret;
    const page = (path: string, cookie?: string) =>
      router.fetch(new Request(new URL(path, origin), { headers: cookie ? { cookie } : {} }));
    try {
      const visitor = await page(routes.shows.index.href());
      assert.equal(visitor.headers.get('cache-control'), 'private, max-age=30');
      assert.match(visitor.headers.get('vary') ?? '', /\bCookie\b/);

      const admin = await page(routes.shows.index.href(), testSession);
      assert.equal(admin.headers.get('cache-control'), 'no-store');

      const missing = await page('/no/such/page');
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get('cache-control'), 'no-store');
    } finally {
      delete process.env.TOKEN_SECRET;
    }
  });
});

describe('asset and HTML payload budgets', () => {
  it('keeps the import map, preloaded modules, global CSS, and compressed HTML within budget', async (t) => {
    const imports = scriptEntry.importMap.imports ?? {};
    const importCount = Object.keys(imports).length;
    const importMapBytes = Buffer.byteLength(JSON.stringify(scriptEntry.importMap));
    // Guard against accidentally exposing a large unbundled package (such as OpenObserve ~200 entries)
    assert.ok(importCount <= 75, `import map grew to ${importCount} entries (max 75)`);
    assert.ok(importMapBytes <= 12_288, `import map grew to ${importMapBytes} bytes (max 12 KiB)`);
    assert.ok(
      scriptEntry.preloads.length <= 35,
      `initial modulepreloads grew to ${scriptEntry.preloads.length} (max 35)`
    );

    let totalCssBytes = 0;
    for (const href of stylesheetHrefs.site) {
      const response = await router.fetch(new URL(href, origin));
      assert.equal(response.status, 200, href);
      totalCssBytes += (await response.arrayBuffer()).byteLength;
    }
    assert.ok(
      totalCssBytes <= 32_768,
      `site global CSS grew to ${totalCssBytes} bytes (max 32 KiB)`
    );

    stubGraphQL(t, {
      'graphql:App': () => ({ data: {} }),
      'graphql:Home': () => ({ data: { shows: { edges: [] }, videos: null, posts: null } }),
      'graphql:Shows': () => ({ data: { shows: { edges: [], pageInfo: { hasNextPage: false } } } }),
      'graphql:Posts': () => ({ data: { posts: { edges: [], pageInfo: { hasNextPage: false } } } }),
    });

    for (const path of [routes.home.href(), routes.shows.index.href(), routes.posts.href()]) {
      const response = await router.fetch(
        new Request(new URL(path, origin), { headers: { 'accept-encoding': 'br' } })
      );
      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get('content-encoding'), 'br', path);
      const compressedBytes = (await response.arrayBuffer()).byteLength;
      assert.ok(
        compressedBytes <= 24_576,
        `${path} compressed HTML grew to ${compressedBytes} bytes (max 24 KiB)`
      );
    }
  });
});
