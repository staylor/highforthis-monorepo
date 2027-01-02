import { readFile } from 'node:fs/promises';

import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { openObserveConfig, RETENTION_DAYS, search } from './openobserve.ts';
import { dailyViews, loadPageViews, topPages } from './page-views.ts';

describe('dailyViews', () => {
  const now = new Date('2026-11-18T17:00:00Z');

  it('has one entry per day, oldest first, with empty days at 0', () => {
    const days = dailyViews([], now, 3);
    assert.deepEqual(days, [
      { date: '2026-11-16', views: 0 },
      { date: '2026-11-17', views: 0 },
      { date: '2026-11-18', views: 0 },
    ]);
  });

  it('groups UTC hours into New York days', () => {
    const days = dailyViews(
      [
        // 10pm on the 17th in New York
        { hour: '2026-11-18T03:00:00', views: 2 },
        // midnight on the 18th in New York
        { hour: '2026-11-18T05:00:00', views: 3 },
        { hour: '2026-11-18T16:00:00Z', views: 1 },
      ],
      now,
      2
    );
    assert.deepEqual(days, [
      { date: '2026-11-17', views: 2 },
      { date: '2026-11-18', views: 4 },
    ]);
  });

  it('ignores hours outside the range', () => {
    assert.deepEqual(dailyViews([{ hour: '2026-10-01T12:00:00', views: 9 }], now, 2), [
      { date: '2026-11-17', views: 0 },
      { date: '2026-11-18', views: 0 },
    ]);
  });

  // New York's clocks went back an hour at 2am on November 1st, 2026, and go forward an hour at
  // 2am on March 14th, 2027, so those days are 25 and 23 hours long.

  it('has 30 days just before midnight in the month after the clocks go back', () => {
    // 11:30pm on November 20th. Counting back 24 hours at a time lands on November 1st twice.
    const days = dailyViews([], new Date('2026-11-21T04:30:00Z'), 30);
    assert.equal(days.length, 30);
    assert.deepEqual(days[0], { date: '2026-10-22', views: 0 });
    assert.deepEqual(days.at(-1), { date: '2026-11-20', views: 0 });
  });

  it('keeps the day the clocks go forward, just after midnight', () => {
    // 12:30am on March 15th. 24 hours earlier was 11:30pm on the 13th.
    const days = dailyViews(
      // noon on the 14th
      [{ hour: '2027-03-14T16:00:00', views: 5 }],
      new Date('2027-03-15T04:30:00Z'),
      3
    );
    assert.deepEqual(days, [
      { date: '2027-03-13', views: 0 },
      { date: '2027-03-14', views: 5 },
      { date: '2027-03-15', views: 0 },
    ]);
  });
});

describe('topPages', () => {
  it('merges URLs by path and sorts by views', () => {
    assert.deepEqual(
      topPages([
        { url: 'https://highforthis.com/shows?page=2', views: 2 },
        { url: 'https://highforthis.com/', views: 5 },
        { url: 'https://highforthis.com/shows/', views: 4 },
        { url: 'not a url', views: 100 },
        { url: 'https://highforthis.com/videos', views: 1 },
      ]),
      [
        { path: '/shows', views: 6 },
        { path: '/', views: 5 },
        { path: '/videos', views: 1 },
      ]
    );
  });

  it('keeps the busiest pages up to the limit', () => {
    const urls = ['a', 'b', 'c'].map((path, index) => ({
      url: `https://highforthis.com/${path}`,
      views: index + 1,
    }));
    assert.deepEqual(
      topPages(urls, 2).map(({ path }) => path),
      ['/c', '/b']
    );
  });

  it('ignores non-HTTP schemes and protocol-relative paths from untrusted RUM input', () => {
    assert.deepEqual(
      topPages([
        { url: 'urn:@evil.com/phish', views: 50 },
        { url: `${'javascript'}:alert(1)`, views: 40 },
        { url: 'data:text/html,<script>alert(1)</script>', views: 30 },
        { url: 'https://highforthis.com//evil.com/phish', views: 20 },
        { url: 'https://highforthis.com/posts', views: 5 },
      ]),
      [{ path: '/posts', views: 5 }]
    );
  });
});

describe('RETENTION_DAYS', () => {
  it('is how long OpenObserve is set to keep data', async () => {
    const dockerfile = await readFile(
      new URL('../../../../../observability/Dockerfile', import.meta.url),
      'utf8'
    );
    assert.equal(
      Number(dockerfile.match(/ZO_COMPACT_DATA_RETENTION_DAYS=(\d+)/)?.[1]),
      RETENTION_DAYS
    );
  });
});

describe('openObserveConfig', () => {
  it('needs a URL, user and password', () => {
    assert.equal(openObserveConfig({ OPENOBSERVE_URL: 'http://o2:5080' }), null);
  });

  it('builds the Basic header and defaults the organization', () => {
    assert.deepEqual(
      openObserveConfig({
        OPENOBSERVE_URL: 'http://o2:5080/',
        OPENOBSERVE_USER: 'test@example.com',
        OPENOBSERVE_PASSWORD: 'test-pass',
      }),
      {
        url: 'http://o2:5080',
        organization: 'default',
        authorization: 'Basic dGVzdEBleGFtcGxlLmNvbTp0ZXN0LXBhc3M=',
      }
    );
  });
});

describe('search', () => {
  it("skips OpenObserve's result cache", async (t) => {
    const urls: URL[] = [];
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
      urls.push(new URL(String(input)));
      return Response.json({ hits: [{ views: 1 }] });
    });
    const config = openObserveConfig({
      OPENOBSERVE_URL: 'http://o2:5080',
      OPENOBSERVE_USER: 'test@example.com',
      OPENOBSERVE_PASSWORD: 'test-pass',
    });
    assert.ok(config);

    const range = {
      start: new Date('2026-11-01T00:00:00Z'),
      end: new Date('2026-12-01T00:00:00Z'),
    };
    assert.deepEqual(await search(config, 'SELECT 1', range), [{ views: 1 }]);
    await search(config, 'SELECT 1', { ...range, type: 'traces' });

    // A cached histogram whose buckets have all passed retention fails every search it overlaps
    assert.deepEqual(
      urls.map((url) => [url.pathname, url.search]),
      [
        ['/api/default/_search', '?type=logs&use_cache=false'],
        ['/api/default/_search', '?type=traces&use_cache=false'],
      ]
    );
  });
});

describe('loadPageViews', () => {
  const config = {
    OPENOBSERVE_URL: 'http://o2:5080',
    OPENOBSERVE_USER: 'test@example.com',
    OPENOBSERVE_PASSWORD: 'test-pass',
  };

  it('reports when OpenObserve is not configured', async () => {
    assert.deepEqual(await loadPageViews(new Date(), {}), { status: 'unconfigured' });
  });

  it('counts views, sessions, days and top pages from three searches', async (t) => {
    const now = new Date('2026-11-18T17:00:00Z');
    const searches: { url: string; sql: string; authorization: string | null }[] = [];
    t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const { query } = JSON.parse(String(init?.body));
      assert.equal(query.start_time, Date.UTC(2026, 10, 16, 5) * 1000);
      searches.push({
        url: String(input),
        sql: query.sql,
        authorization: new Headers(init?.headers).get('Authorization'),
      });
      if (query.sql.includes('histogram')) {
        return Response.json({ hits: [{ hour: '2026-11-18T16:00:00', views: 3 }] });
      }
      if (query.sql.includes('session_id')) {
        return Response.json({ hits: [{ views: 3, sessions: 2 }] });
      }
      return Response.json({ hits: [{ url: 'https://highforthis.com/shows', views: 3 }] });
    });

    const result = await loadPageViews(now, config);
    assert.equal(result.status, 'ok');
    const { pageViews } = result as Extract<typeof result, { status: 'ok' }>;
    assert.equal(pageViews.views, 3);
    assert.equal(pageViews.sessions, 2);
    assert.equal(pageViews.days.length, 3);
    assert.deepEqual(pageViews.days.at(-1), { date: '2026-11-18', views: 3 });
    assert.deepEqual(pageViews.topPages, [{ path: '/shows', views: 3 }]);
    assert.equal(searches.length, 3);
    assert.ok(
      searches.every(
        ({ url }) => url === 'http://o2:5080/api/default/_search?type=logs&use_cache=false'
      )
    );
    assert.ok(searches.every(({ authorization }) => authorization?.startsWith('Basic ')));
  });

  it("reports an error when OpenObserve can't answer", async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response('down', { status: 502 }));
    assert.deepEqual(await loadPageViews(new Date(), config), { status: 'error' });
  });
});
