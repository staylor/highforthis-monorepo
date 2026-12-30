import { spawn, type ChildProcess } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { chromium } from '@playwright/test';
import lighthouse, { desktopConfig, type Flags, type Result } from 'lighthouse';

import { credentials, databaseUrl, root } from './support/env.ts';
import { seedMapPreview } from './support/map-preview.ts';

const REPORT_DIR = path.join(root, 'e2e/lighthouse-report');
const DETAIL_PREFIXES = ['/post/', '/artist/', '/venue/', '/video/', '/podcast/', '/shows/'];

const CORE_PATHS = [
  '/',
  '/shows',
  '/shows/calendar',
  '/shows/map',
  '/shows/history',
  '/shows/stats/artist',
  '/shows/stats/venue',
  '/places',
  '/posts',
  '/videos',
  '/podcast',
  '/es/shows',
];

/** Each has to score 100. */
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo', 'agentic-browsing'];

const METRIC_THRESHOLDS: Record<string, { max: number; unit: string }> = {
  'cumulative-layout-shift': { max: 0.05, unit: '' },
  'total-blocking-time': { max: 200, unit: ' ms' },
};

interface PageSummary {
  url: string;
  label: string;
  reportSlug: string;
  scores: Record<string, number>;
  metrics: Record<string, string>;
  failures: string[];
  diagnostics: { category: string; id: string; title: string; detail?: string }[];
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Could not allocate a local TCP port.')));
        return;
      }
      const { port } = address;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealth(url: string, proc: ChildProcess, name: string, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`${name} exited early with code ${proc.exitCode}.`);
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
    } catch {
      // Still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${name} at ${url}.`);
}

async function seedUpcomingShows(graphqlOrigin: string) {
  const auth = await fetch(`${graphqlOrigin}/auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials()),
  });
  const { token, error } = (await auth.json()) as { token?: string; error?: string };
  if (!auth.ok || !token) {
    throw new Error(`Could not sign the test admin into GraphQL: ${error ?? auth.status}.`);
  }
  const gql = async <T>(query: string, variables?: Record<string, unknown>): Promise<T> => {
    const response = await fetch(`${graphqlOrigin}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await response.json()) as { data: T; errors?: { message: string }[] };
    if (body.errors?.length) {
      throw new Error(body.errors.map((e) => e.message).join('\n'));
    }
    return body.data;
  };

  // Skip seeding if the database already has upcoming shows
  const existing = await gql<{ shows: { edges: { node: { id: string } }[] } }>(
    `{ shows(first: 1, latest: true) { edges { node { id } } } }`
  );
  if (existing.shows.edges.length > 0) {
    return async () => {};
  }

  // Pick a seeded artist with Apple Music artwork and two placed venues in distinct cities
  // so /, /shows, /shows/calendar, /shows/map, and /shows/:id are audited with realistic content
  const seeded = await gql<{
    artists: { edges: { node: { id: string; appleMusic: { artwork: { url: string } } | null } }[] };
    venues: {
      edges: {
        node: {
          id: string;
          city: string | null;
          state: string | null;
          coordinates: { latitude: number | null; longitude: number | null } | null;
        };
      }[];
    };
  }>(`{
    artists(first: 50) { edges { node { id appleMusic { artwork { url } } } } }
    venues(first: 100) { edges { node { id city state coordinates { latitude longitude } } } }
  }`);
  const artist =
    seeded.artists.edges.find(({ node }) => Boolean(node.appleMusic?.artwork.url))?.node ??
    seeded.artists.edges[0]?.node;
  const placed = seeded.venues.edges
    .map(({ node }) => node)
    .filter(
      (v) =>
        typeof v.coordinates?.latitude === 'number' && typeof v.coordinates?.longitude === 'number'
    );
  const firstVenue = placed.find((v) => v.state === 'NY') ?? placed[0];
  const secondVenue =
    placed.find((v) => v.id !== firstVenue?.id && v.state && v.state !== firstVenue?.state) ??
    placed.find((v) => v.id !== firstVenue?.id);
  if (!artist || !firstVenue) {
    return async () => {};
  }

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const createdIds: string[] = [];
  const create = async (venue: string, title?: string) => {
    const { createShow } = await gql<{ createShow: { id: string } }>(
      `mutation ($input: CreateShowInput!) { createShow(input: $input) { id } }`,
      { input: { artists: [artist.id], venue, title, schedule: { localDate: tomorrow } } }
    );
    createdIds.push(createShow.id);
  };
  const remove = async () => {
    if (createdIds.length === 0) return;
    await gql(`mutation ($ids: [String!]!) { removeShow(ids: $ids) }`, { ids: createdIds });
  };
  try {
    await create(firstVenue.id, '[lighthouse] Upcoming Showcase');
    if (secondVenue) await create(secondVenue.id);
    return remove;
  } catch (error) {
    // An explicitly configured E2E database survives this run, even on partial setup.
    await remove();
    throw error;
  }
}

/** Serves locally generated map previews and proxies every other upload to the live bucket. */
async function startUploadsProxy(
  previewDir: string
): Promise<{ origin: string; close: () => Promise<void> }> {
  const upstreamBase = (
    process.env.UPLOADS_URL ||
    `https://storage.googleapis.com/${process.env.GCS_BUCKET || 'wonderboymusic'}`
  ).replace(/\/+$/, '');
  const rootDir = path.resolve(previewDir);
  const server: HttpServer = createHttpServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url || '/', 'http://localhost');
      const relative = decodeURIComponent(pathname).replace(/^\/+/, '');
      const localFile = path.resolve(rootDir, relative);
      if (localFile.startsWith(`${rootDir}${path.sep}`) && existsSync(localFile)) {
        const bytes = readFileSync(localFile);
        res.writeHead(200, {
          'content-type': 'image/avif',
          'content-length': String(bytes.byteLength),
          'cache-control': 'public, max-age=31536000, immutable',
        });
        res.end(req.method === 'HEAD' ? undefined : bytes);
        return;
      }
      const upstream = await fetch(`${upstreamBase}${pathname}`, {
        method: req.method === 'HEAD' ? 'HEAD' : 'GET',
        signal: AbortSignal.timeout(10_000),
      });
      const headers: Record<string, string> = {};
      for (const name of ['content-type', 'cache-control']) {
        const value = upstream.headers.get(name);
        if (value) headers[name] = value;
      }
      const body = req.method === 'HEAD' ? undefined : Buffer.from(await upstream.arrayBuffer());
      if (body) headers['content-length'] = String(body.byteLength);
      res.writeHead(upstream.status, headers);
      res.end(body);
    } catch {
      res.writeHead(502);
      res.end('Upstream error');
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Could not bind local uploads proxy.');
  }
  return {
    origin: `http://localhost:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function startLocalServers() {
  const database = databaseUrl();
  if (!database) {
    throw new Error(
      'Set E2E_DATABASE_URL or run via `pnpm test:lighthouse` to configure Postgres.'
    );
  }
  const [graphqlPort, webPort] = await Promise.all([freePort(), freePort()]);
  const graphqlOrigin = `http://localhost:${graphqlPort}`;
  const webOrigin = `http://localhost:${webPort}`;
  const children: ChildProcess[] = [];
  let cleanupSeed: (() => Promise<void>) | undefined;
  let previewDir: string | undefined;
  let uploadsProxy: Awaited<ReturnType<typeof startUploadsProxy>> | undefined;
  let restorePreview: (() => void) | undefined;

  const stop = async () => {
    try {
      try {
        await cleanupSeed?.();
      } finally {
        restorePreview?.();
      }
    } finally {
      cleanupSeed = undefined;
      restorePreview = undefined;
      await uploadsProxy?.close();
      uploadsProxy = undefined;
      if (previewDir) {
        rmSync(previewDir, { recursive: true, force: true });
        previewDir = undefined;
      }
      await Promise.all(
        children.map(
          (child) =>
            new Promise<void>((resolve) => {
              if (child.exitCode !== null || child.killed) {
                resolve();
                return;
              }
              child.once('exit', () => resolve());
              child.kill('SIGTERM');
              setTimeout(() => {
                if (child.exitCode === null) child.kill('SIGKILL');
              }, 3_000).unref();
            })
        )
      );
    }
  };

  try {
    const tsxLoader = ['remix', 'node-tsx'].join('/');
    const gqlProc = spawn('node', ['--import', tsxLoader, 'src/index.ts'], {
      cwd: path.join(root, 'graphql'),
      env: {
        ...process.env,
        NODE_ENV: 'development',
        LOG_LEVEL: 'error',
        DATABASE_URL: database,
        GRAPHQL_PORT: String(graphqlPort),
        PASSWORD_LOGIN_ENABLED: 'true',
        WEBAUTHN_ORIGIN: webOrigin,
        WEBAUTHN_RP_ID: 'localhost',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    children.push(gqlProc);
    await waitForHealth(`${graphqlOrigin}/health`, gqlProc, 'graphql');
    cleanupSeed = await seedUpcomingShows(graphqlOrigin);

    previewDir = mkdtempSync(path.join(os.tmpdir(), 'hft-lighthouse-maps-'));
    restorePreview = seedMapPreview(database, previewDir);
    uploadsProxy = await startUploadsProxy(previewDir);

    const webProc = spawn('node', ['--import', tsxLoader, 'server.ts'], {
      cwd: path.join(root, 'web'),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        LOG_LEVEL: 'error',
        PORT: String(webPort),
        GQL_HOST: graphqlOrigin,
        UPLOADS_URL: uploadsProxy.origin,
        PASSWORD_LOGIN_ENABLED: 'true',
        TOKEN_SECRET: 'lighthouse-session-secret',
        SIGN_IN_RATE_LIMITS: 'off',
      },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    children.push(webProc);
    await waitForHealth(`${webOrigin}/health`, webProc, 'web');

    return { origin: webOrigin, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

/** Discovers one representative detail path of each kind from /sitemap.xml. */
async function discoverDetailPaths(origin: string) {
  try {
    const response = await fetch(new URL('/sitemap.xml', origin), {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return [];
    const xml = await response.text();
    const skip = ['/shows/calendar', '/shows/history', '/shows/map', '/shows/stats'];
    const picked = new Map<string, string>();
    for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      if (!URL.canParse(loc)) continue;
      const { pathname } = new URL(loc);
      if (skip.some((excluded) => pathname.startsWith(excluded))) continue;
      const match = DETAIL_PREFIXES.find(
        (prefix) => pathname.startsWith(prefix) && pathname !== prefix
      );
      if (match && !picked.has(match)) {
        picked.set(match, pathname);
      }
    }
    return [...picked.values()];
  } catch {
    return [];
  }
}

function slugFor(url: string, index: number) {
  const { pathname } = new URL(url);
  const clean = pathname.replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9-]+/g, '-') || 'home';
  return `${String(index + 1).padStart(2, '0')}-${clean}`;
}

function evaluateResult(url: string, lhr: Result, reportSlug: string): PageSummary {
  const parsed = new URL(url);
  const label = parsed.pathname + parsed.search;
  const scores: Record<string, number> = {};
  const failures: string[] = [];
  const diagnostics: PageSummary['diagnostics'] = [];

  for (const id of CATEGORIES) {
    if (!lhr.categories[id]) failures.push(`Missing Lighthouse category ${id}`);
  }

  for (const [id, category] of Object.entries(lhr.categories)) {
    const raw = category.score ?? 0;
    scores[id] = Math.round(raw * 100);
    if (raw < 1 && CATEGORIES.includes(id)) {
      failures.push(`${category.title} score ${scores[id]} < 100`);
    }

    for (const ref of category.auditRefs) {
      const audit = lhr.audits[ref.id];
      if (!audit || audit.score === null || audit.score >= 1) continue;
      diagnostics.push({
        category: category.title,
        id: ref.id,
        title: audit.title,
        detail: audit.displayValue,
      });
    }
  }

  for (const [auditId, limit] of Object.entries(METRIC_THRESHOLDS)) {
    const value = lhr.audits[auditId]?.numericValue;
    if (typeof value === 'number' && value > limit.max) {
      const formatted =
        auditId === 'cumulative-layout-shift' ? value.toFixed(3) : Math.round(value);
      failures.push(
        `${lhr.audits[auditId].title} ${formatted}${limit.unit} > ${limit.max}${limit.unit}`
      );
    }
  }

  const metrics: Record<string, string> = {};
  for (const id of [
    'first-contentful-paint',
    'largest-contentful-paint',
    'total-blocking-time',
    'cumulative-layout-shift',
  ]) {
    if (lhr.audits[id]?.displayValue) {
      metrics[id] = lhr.audits[id].displayValue;
    }
  }

  return { url, label, reportSlug, scores, metrics, failures, diagnostics };
}

function renderMarkdown(summaries: PageSummary[], preset: string) {
  const lines = [
    `### Lighthouse (${preset})`,
    '',
    '| Route | Perf | A11y | Best Practices | SEO | Agentic | FCP | LCP | TBT | CLS |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  ];
  for (const page of summaries) {
    const s = page.scores;
    const m = page.metrics;
    lines.push(
      `| \`${page.label}\` | ${s.performance ?? '—'} | ${s.accessibility ?? '—'} | ${s['best-practices'] ?? '—'} | ${s.seo ?? '—'} | ${s['agentic-browsing'] ?? '—'} | ${m['first-contentful-paint'] ?? '—'} | ${m['largest-contentful-paint'] ?? '—'} | ${m['total-blocking-time'] ?? '—'} | ${m['cumulative-layout-shift'] ?? '—'} |`
    );
  }
  return lines.join('\n');
}

function inspectReports(filter?: string) {
  if (!existsSync(REPORT_DIR)) {
    throw new Error(`No reports found at ${REPORT_DIR}. Run \`pnpm test:lighthouse\` first.`);
  }
  const needle = filter?.toLowerCase();
  const files = readdirSync(REPORT_DIR)
    .filter((name) => name.endsWith('.json') && (!needle || name.toLowerCase().includes(needle)))
    .toSorted();
  if (files.length === 0) {
    throw new Error(`No matching JSON reports in ${REPORT_DIR}.`);
  }
  for (const file of files) {
    const lhr = JSON.parse(readFileSync(path.join(REPORT_DIR, file), 'utf8')) as Result;
    const scores = Object.fromEntries(
      Object.entries(lhr.categories).map(([id, cat]) => [id, Math.round((cat.score ?? 0) * 100)])
    );
    console.log(`\n=== ${lhr.finalDisplayedUrl} (${file}) ===`);
    console.log('Scores:', JSON.stringify(scores));
    const seen = new Set<string>();
    for (const category of Object.values(lhr.categories)) {
      for (const ref of category.auditRefs) {
        if (seen.has(ref.id)) continue;
        const audit = lhr.audits[ref.id];
        if (!audit || audit.score === null || audit.score >= 1) continue;
        seen.add(ref.id);
        console.log(
          `  [${category.title}] ${ref.id} (score=${audit.score}, weight=${ref.weight}): ${audit.title}${audit.displayValue ? ` — ${audit.displayValue}` : ''}`
        );
        const details = audit.details as { items?: Record<string, unknown>[] } | undefined;
        for (const item of (details?.items ?? []).slice(0, 4)) {
          console.log(`    ${JSON.stringify(item).slice(0, 260)}`);
        }
      }
    }
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      url: { type: 'string', multiple: true },
      origin: { type: 'string' },
      preset: { type: 'string', default: 'mobile' },
      json: { type: 'boolean', default: false },
      'no-assert': { type: 'boolean', default: false },
      inspect: { type: 'boolean', default: false },
    },
  });

  if (values.inspect) {
    inspectReports(positionals[0]);
    return;
  }

  const presets: ('mobile' | 'desktop')[] =
    values.preset === 'all'
      ? ['mobile', 'desktop']
      : [values.preset === 'desktop' ? 'desktop' : 'mobile'];
  let stopServers: (() => Promise<void>) | undefined;
  let urls: string[];

  try {
    if (values.url && values.url.length > 0) {
      urls = values.url;
    } else {
      let origin = values.origin?.replace(/\/+$/, '');
      if (!origin) {
        const local = await startLocalServers();
        origin = local.origin;
        stopServers = local.stop;
      }
      const details = await discoverDetailPaths(origin);
      // The seeded audit must cover every detail template even if sitemap discovery failed.
      if (!values.origin && !values['no-assert']) {
        const missing = DETAIL_PREFIXES.filter(
          (prefix) => !details.some((path) => path.startsWith(prefix))
        );
        if (missing.length) {
          throw new Error(`Missing detail pages in the local sitemap for ${missing.join(', ')}`);
        }
      }
      urls = [...CORE_PATHS, ...details].map((pathname) => new URL(pathname, origin).href);
    }

    rmSync(REPORT_DIR, { recursive: true, force: true });
    mkdirSync(REPORT_DIR, { recursive: true });

    const chromePort = await freePort();
    const browser = await chromium.launch({
      headless: true,
      args: [
        `--remote-debugging-port=${chromePort}`,
        '--no-first-run',
        '--no-default-browser-check',
      ],
    });

    const results: { preset: 'mobile' | 'desktop'; summaries: PageSummary[] }[] = [];
    const maxPerfAttempts = process.env.CI ? 2 : 1;
    try {
      for (const preset of presets) {
        const summaries: PageSummary[] = [];
        const config = preset === 'desktop' ? desktopConfig : undefined;
        for (const [index, url] of urls.entries()) {
          const baseSlug = slugFor(url, index);
          const slug = presets.length > 1 ? `${preset}-${baseSlug}` : baseSlug;
          const flags: Flags = {
            port: chromePort,
            hostname: '127.0.0.1',
            output: ['json', 'html'],
            logLevel: 'error',
          };
          // Each page is loaded once before its audit, so the audit is of a browser with nothing
          // kept, on a server that has served the page before. What the server fetches on
          // a page's first request and keeps takes a real connection no longer: the request for
          // it arrives after it's ready. Match the audited form factor so responsive srcset choices
          // are warmed too.
          const warm = await browser.newPage(
            preset === 'desktop'
              ? { viewport: { width: 1350, height: 940 }, deviceScaleFactor: 1 }
              : { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 }
          );
          // The audit is what says a page doesn't load
          await warm.goto(url, { waitUntil: 'load' }).catch(() => {});
          await warm.close();

          let summary!: PageSummary;
          for (let attempt = 1; attempt <= maxPerfAttempts; attempt++) {
            const runnerResult = await lighthouse(url, flags, config);
            if (!runnerResult) {
              throw new Error(`Lighthouse returned no result for ${url}`);
            }
            const [jsonReport, htmlReport] = Array.isArray(runnerResult.report)
              ? runnerResult.report
              : [runnerResult.report, ''];
            writeFileSync(path.join(REPORT_DIR, `${slug}.json`), jsonReport);
            if (htmlReport) {
              writeFileSync(path.join(REPORT_DIR, `${slug}.html`), htmlReport);
            }
            summary = evaluateResult(url, runnerResult.lhr, slug);
            // A blank placeholder can score 100 while Chrome measures the heading instead.
            if (stopServers && summary.label === '/shows/map') {
              const details = runnerResult.lhr.audits['lcp-breakdown-insight']?.details as
                | { items?: { type: string; snippet?: string }[] }
                | undefined;
              const element = details?.items?.find((item) => item.type === 'node');
              if (!element?.snippet?.includes('/img/u/maps/shows/')) {
                summary.failures.push('The seeded shows map preview was not the LCP element');
              }
            }
            // Retry once in CI only when a performance blip is the sole failure, matching
            // Playwright's CI retry policy without masking deterministic regressions.
            const nonPerfFailed = Object.entries(summary.scores).some(
              ([id, score]) => id !== 'performance' && score < 100
            );
            if (summary.failures.length === 0 || nonPerfFailed || attempt === maxPerfAttempts) {
              break;
            }
            console.warn(
              `  RETRY ${summary.label} (${preset}): ${summary.failures.join('; ')} (attempt ${attempt}/${maxPerfAttempts})`
            );
          }
          summaries.push(summary);
        }
        results.push({ preset, summaries });
      }
    } finally {
      await browser.close();
    }

    if (process.env.GITHUB_STEP_SUMMARY) {
      for (const { preset, summaries } of results) {
        appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${renderMarkdown(summaries, preset)}\n\n`);
      }
    }

    if (values.json) {
      const payload =
        results.length === 1
          ? { preset: results[0].preset, reportDir: REPORT_DIR, pages: results[0].summaries }
          : {
              preset: 'all',
              reportDir: REPORT_DIR,
              presets: results.map(({ preset, summaries }) => ({ preset, pages: summaries })),
            };
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      for (const { preset, summaries } of results) {
        console.log(renderMarkdown(summaries, preset));
        for (const page of summaries) {
          for (const failure of page.failures) {
            console.error(`  FAIL  ${page.label} (${preset}): ${failure}`);
            if (process.env.GITHUB_ACTIONS) {
              console.error(`::error title=Lighthouse (${preset} ${page.label})::${failure}`);
            }
          }
          if (page.failures.length > 0) {
            for (const diag of page.diagnostics) {
              console.log(
                `        [${diag.category}] ${diag.id}: ${diag.title}${diag.detail ? ` (${diag.detail})` : ''}`
              );
            }
          }
        }
      }
      console.log(`\nReports written to ${REPORT_DIR}`);
    }

    const failed = results.some(({ summaries }) =>
      summaries.some((page) => page.failures.length > 0)
    );
    if (failed && !values['no-assert']) {
      process.exitCode = 1;
    }
  } finally {
    await stopServers?.();
  }
}

await main();
