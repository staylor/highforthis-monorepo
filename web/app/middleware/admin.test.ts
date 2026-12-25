import * as assert from 'remix/assert';
import { createRouter } from 'remix/router';
import { afterEach, beforeEach, describe, it, type TestContext } from 'remix/test';

import { get, post } from '#/actions/admin/controller.fixtures.ts';
import { testSecret, testSession, testToken } from '#/lib/admin/session.fixtures.ts';
import { routes } from '#/routes.ts';

import { Admin, requireAdmin, sameOrigin } from './admin.ts';
import { proxies } from './app.ts';

const origin = 'http://localhost';

/**
 * Answers GraphQL's /auth/session with each status in turn (the last one repeats), recording the
 * tokens it was asked about.
 */
function stubAuthSession(t: TestContext, ...statuses: number[]) {
  const tokens: (string | null)[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    assert.equal(url.pathname, '/auth/session');
    tokens.push(new Headers(init?.headers).get('authorization'));
    const status = statuses.length > 1 ? statuses.shift()! : statuses[0];
    return new Response(null, { status });
  });
  return tokens;
}

describe('requireAdmin', () => {
  const router = createRouter({ middleware: [requireAdmin()] });
  router.get('/admin/check', (context) => Response.json({ token: context.get(Admin).token }));

  const check = (cookie?: string) =>
    router.fetch(
      new Request(new URL('/admin/check', origin), { headers: cookie ? { cookie } : {} })
    );

  beforeEach(() => {
    process.env.TOKEN_SECRET = testSecret;
  });
  afterEach(() => {
    delete process.env.TOKEN_SECRET;
  });

  it('sends someone without a session to the login page', async (t) => {
    const tokens = stubAuthSession(t, 200);
    const response = await check();
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/login/unauthorized');
    assert.deepEqual(tokens, [], 'GraphQL is not asked');
  });

  it('lets an admin session GraphQL accepts through, with its token', async (t) => {
    const tokens = stubAuthSession(t, 200);
    const response = await check(testSession);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { token: testToken });
    assert.deepEqual(tokens, [`Bearer ${testToken}`]);
  });

  it('removes a session GraphQL rejects and sends them to log in', async (t) => {
    stubAuthSession(t, 401, 403);
    for (const status of [401, 403]) {
      const response = await check(testSession);
      assert.equal(response.status, 302, String(status));
      assert.equal(response.headers.get('location'), '/login/unauthorized');
      const cookie = response.headers.get('set-cookie') ?? '';
      assert.match(cookie, /^__session=;/);
      assert.match(cookie, /Max-Age=0/);
    }
  });

  it("answers 503 when GraphQL can't check the session", async (t) => {
    stubAuthSession(t, 500);
    const response = await check(testSession);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('set-cookie'), null);
  });

  // It threw, and the error page answered 500
  it("answers 503 when GraphQL can't be reached, and keeps the session", async (t) => {
    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const response = await check(testSession);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('set-cookie'), null);
  });
});

describe('sameOrigin', () => {
  const router = createRouter({ middleware: [sameOrigin()] });
  router.get('/admin/form', () => new Response('page'));
  router.post('/admin/form', () => new Response('saved'));

  const post = (headers: Record<string, string>) =>
    router.fetch(new Request(new URL('/admin/form', origin), { method: 'POST', headers }));

  it('lets a form post from this site through', async () => {
    const response = await post({ origin });
    assert.equal(await response.text(), 'saved');
  });

  it("rejects a form post from another site, or from an origin that isn't one", async () => {
    for (const from of ['https://evil.example', 'null', 'not a url']) {
      const response = await post({ origin: from });
      assert.equal(response.status, 400, from);
    }
  });

  it('lets reads and posts without an Origin header through, as React Router did', async () => {
    assert.equal(await (await post({})).text(), 'saved');
    const page = await router.fetch(
      new Request(new URL('/admin/form', origin), { headers: { origin: 'https://evil.example' } })
    );
    assert.equal(await page.text(), 'page');
  });

  it('goes by what the browser says in Sec-Fetch-Site, which pages cannot set', async () => {
    for (const site of ['cross-site', 'same-site']) {
      const response = await post({ 'sec-fetch-site': site });
      assert.equal(response.status, 400, `${site}, without an Origin`);
    }
    const sibling = await post({
      'sec-fetch-site': 'same-site',
      origin: 'http://graphql.localhost',
    });
    assert.equal(sibling.status, 400, 'another subdomain of this site');
    assert.equal(await (await post({ 'sec-fetch-site': 'same-origin', origin })).text(), 'saved');
    assert.equal(await (await post({ 'sec-fetch-site': 'none' })).text(), 'saved');
  });
});

interface AnyRoute {
  method: string;
  href: (params: Record<string, string>) => string;
}

/** Every route in a route map, however deep */
function allRoutes(map: object): AnyRoute[] {
  return Object.values(map).flatMap((value: AnyRoute | object) =>
    'href' in value ? [value] : allRoutes(value)
  );
}

// adminController() and adminAction() are how admin routes are made, so none can leave either out
describe('every admin route', () => {
  // Any value fills a route's params; an optional one is filled too
  const params = new Proxy({}, { get: () => 'x' });
  const adminRoutes = allRoutes(routes.admin).map((route) => ({
    method: route.method,
    path: route.href(params),
  }));

  it('sends someone signed out to log in, without asking GraphQL', async (t) => {
    const asked = t.mock.method(globalThis, 'fetch', async () => new Response(null));
    const pages = adminRoutes.filter(({ method }) => method === 'GET');
    assert.ok(pages.length > 20);
    for (const { path } of pages) {
      const response = await get(path, '');
      assert.equal(response.headers.get('location'), '/login/unauthorized', path);
    }
    assert.equal(asked.mock.callCount(), 0);
  });

  it('turns a post from another site away before its session is checked', async (t) => {
    const asked = t.mock.method(globalThis, 'fetch', async () => new Response(null));
    const posts = adminRoutes.filter(({ method }) => method === 'POST');
    assert.ok(posts.length > 20);
    for (const { path } of posts) {
      const response = await post(path, '', 'https://evil.example');
      assert.equal(response.status, 400, path);
    }
    assert.equal(asked.mock.callCount(), 0);
  });
});

describe('proxies', () => {
  const router = createRouter({ middleware: [proxies()] });
  router.get('/admin/user', () => new Response('from web'));

  it("forwards uploads to GraphQL with the admin's token, which the browser can't read", async (t) => {
    process.env.TOKEN_SECRET = testSecret;
    const forwarded: {
      url: string;
      authorization: string | null;
      cookie: string | null;
      body: string;
    }[] = [];
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      forwarded.push({
        url: request.url,
        authorization: request.headers.get('authorization'),
        cookie: request.headers.get('cookie'),
        body: await request.text(),
      });
      return Response.json(['upload-1']);
    });
    const upload = (cookie?: string) =>
      router.fetch(
        new Request(new URL('/upload', origin), {
          method: 'POST',
          body: 'file bytes',
          headers: cookie ? { cookie, origin } : { origin },
        })
      );
    try {
      assert.deepEqual(await (await upload(testSession)).json(), ['upload-1']);
      assert.equal((await upload()).status, 401);
    } finally {
      delete process.env.TOKEN_SECRET;
    }
    assert.equal(forwarded.length, 1);
    assert.equal(new URL(forwarded[0].url).pathname, '/upload');
    assert.notEqual(new URL(forwarded[0].url).origin, origin);
    assert.equal(forwarded[0].authorization, `Bearer ${testToken}`);
    assert.equal(forwarded[0].cookie, null);
    assert.equal(forwarded[0].body, 'file bytes');
  });

  it("won't turn the admin's cookie into a token for another site's upload", async (t) => {
    process.env.TOKEN_SECRET = testSecret;
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(['upload-1']));
    const upload = (method: string, headers: Record<string, string>) =>
      router.fetch(
        new Request(new URL('/upload', origin), {
          method,
          body: method === 'POST' ? 'file bytes' : undefined,
          headers: { cookie: testSession, ...headers },
        })
      );
    try {
      assert.equal((await upload('POST', { origin: 'https://evil.example' })).status, 400);
      assert.equal((await upload('POST', { 'sec-fetch-site': 'same-site' })).status, 400);
      const get = await upload('GET', {});
      assert.equal(get.status, 405);
      assert.equal(get.headers.get('allow'), 'POST');
    } finally {
      delete process.env.TOKEN_SECRET;
    }
    assert.equal(fetch.mock.calls.length, 0);
  });

  it('forwards passkey sign-in and the API to GraphQL without cookies, and leaves the rest to this app', async (t) => {
    const forwarded: { path: string; cookie: string | null }[] = [];
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      forwarded.push({
        path: new URL(request.url).pathname,
        cookie: request.headers.get('cookie'),
      });
      return new Response('from graphql');
    });
    const text = async (path: string, method = 'GET') =>
      (
        await router.fetch(
          new Request(new URL(path, origin), { method, headers: { cookie: 'a=1' } })
        )
      ).text();

    assert.equal(await text('/admin/user'), 'from web');
    assert.equal(await text('/auth/passkeys/authenticate/options', 'POST'), 'from graphql');
    assert.equal(await text('/graphql'), 'from graphql');
    // Uploads are served from the bucket, passkeys are managed through the admin, and only exact /graphql proxies
    for (const path of [
      '/uploads/image.jpg',
      '/auth/passkeys',
      '/auth/passkeys/register/options',
      '/graphql/extra',
      '/graphql.json',
    ]) {
      assert.equal((await router.fetch(new Request(new URL(path, origin)))).status, 404, path);
    }
    assert.deepEqual(forwarded, [
      { path: '/auth/passkeys/authenticate/options', cookie: null },
      { path: '/graphql', cookie: null },
    ]);
  });
});
