// The public site's pages, each rendered through the router from what GraphQL would answer.
import * as assert from 'remix/assert';
import { describe, it, type TestContext } from 'remix/test';

import {
  mapDrawing,
  mapPreviewFolder,
  placesMapSnapshot,
  showsMapSnapshot,
  viewOf,
} from '@highforthis/shared/areas';
import {
  PLACES_MAPS,
  SHOWS_MAP_FRAMES,
  showsMapFrames,
  type PlacesMap,
} from '@highforthis/shared/shows-map';
import { calendarDate } from '@highforthis/shared/time';

import {
  inLocale,
  LANGUAGE_NAMES,
  LOCALES,
  TRANSLATED_LOCALES,
  type Locale,
  withoutLocale,
} from '#/lib/locales.ts';
import { mapLibrary } from '#/lib/maplibre-bundle.ts';
import { router } from '#/router.ts';
import { routes } from '#/routes.ts';

const origin = 'http://localhost';
const storage = 'https://storage.googleapis.com/wonderboymusic';

interface Operation {
  operationName: string;
  query: string;
  variables: Record<string, unknown>;
}

/**
 * Stands in for GraphQL: answers each operation by name with its data, or with what a function
 * makes of its variables, and records them.
 */
function stubGraphQL(t: TestContext, answers: Record<string, unknown>) {
  const operations: Operation[] = [];
  t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    const operation: Operation = JSON.parse(String(init?.body));
    operations.push(operation);
    const answer = answers[operation.operationName];
    const data = typeof answer === 'function' ? answer(operation.variables) : answer;
    return data === undefined
      ? Response.json({ errors: [{ message: `unstubbed ${operation.operationName}` }] })
      : Response.json({ data });
  });
  return operations;
}

async function page(path: string) {
  const response = await router.fetch(new URL(path, origin));
  return { status: response.status, headers: response.headers, html: await response.text() };
}

/** An <a> to `href`, with what it holds. */
const link = (html: string, href: string) =>
  html.match(
    new RegExp(`<a [^>]*href="${href.replace(/[?.]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</a>`)
  )?.[1];

/** A page's text, without its markup. */
const textOf = (html: string) =>
  html
    .slice(html.indexOf('<body'))
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

const entities: Record<string, string> = {
  '&#39;': "'",
  '&quot;': '"',
  '&lt;': '<',
  '&gt;': '>',
  '&amp;': '&',
};

/** A meta tag's content as it reads, by its name or, as Open Graph's are, its property. */
const meta = (html: string, name: string) =>
  html
    .match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1]
    .replace(/&(?:#39|quot|lt|gt|amp);/g, (entity) => entities[entity]);

/** The address a page says is its own. */
const canonical = (html: string) => html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];

/** A page's structured data: each thing it's about, by its type. */
function structured(html: string): Record<string, any> {
  const json = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  const things: Record<string, any>[] = json ? JSON.parse(json)['@graph'] : [];
  return Object.fromEntries(things.map((thing) => [thing['@type'], thing]));
}

/** The way to a page from its section, as its structured data has it: each step's name and address */
const trailOf = (html: string) =>
  structured(html).BreadcrumbList?.itemListElement.map((item: any) => [item.name, item.item]);

/** What a page's h1s say, without their markup. A page has one: its title. */
const titles = (html: string) =>
  Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g), ([, title]) =>
    title
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );

// --- What GraphQL answers

const App = {
  siteSettings: {
    id: 'site',
    copyrightText: '&copy; 2026 <a href="https://example.com/us">Us</a><script>alert(1)</script>',
    language: 'en-US',
    siteTitle: 'High for This',
    siteUrl: 'https://highforthis.com',
    tagline: 'Music as it happens.',
  },
  podcastSettings: {
    id: 'podcast',
    description: 'Talking about shows',
    feedLink: 'https://highforthis.com/podcast.xml',
    title: 'The Podcast',
    image: { id: 'i1', destination: '2024/01', fileName: 'podcast.jpg' },
  },
};

const wilco = { id: 'a1', name: 'Wilco', slug: 'wilco' };
const spoon = { id: 'a2', name: 'Spoon', slug: 'spoon' };
const bowery = { id: 'v1', name: 'Bowery Ballroom', slug: 'bowery-ballroom' };

const june14 = { localDate: '2030-06-14', localTime: '20:00' };
const july4 = { localDate: '2030-07-04', localTime: '19:30' };

const show = (
  id: string,
  schedule: { localDate: string; localTime?: string },
  artists: object[],
  fields: object = {}
) => ({
  cursor: `cursor-${id}`,
  node: {
    id,
    schedule,
    title: null,
    url: null,
    artists,
    venue: bowery,
    ...fields,
  },
});

const shows = {
  edges: [
    show('s1', june14, [wilco]),
    show('s2', july4, [wilco, spoon]),
    show('s3', july4, [spoon], { title: 'Fourth of July Jam', url: 'https://tickets.example/jam' }),
  ],
  pageInfo: { hasNextPage: false },
};

const video = (id: string) => ({
  id,
  dataId: `youtube-${id}`,
  slug: `video-${id}`,
  title: `Video ${id}`,
  publishedISO: '2024-11-22T02:10:05Z',
  thumbnails: [{ height: 360, url: `https://i.ytimg.com/vi/${id}/hq.jpg`, width: 480 }],
});

const videos = {
  count: 2,
  edges: [
    { cursor: 'cursor-1', node: video('1') },
    { cursor: 'cursor-2', node: video('2') },
  ],
  pageInfo: { hasNextPage: true, hasPreviousPage: false },
};

const text = (value: string, format = 0) => ({ type: 'text', text: value, format });
const cover = {
  id: 'm1',
  destination: '2024/05',
  crops: [{ fileName: 'cover-640x0.jpg', height: 360, width: 640 }],
};

const post = {
  id: 'p1',
  date: Date.UTC(2024, 11, 26, 1),
  updatedAt: Date.UTC(2024, 11, 28, 15, 30),
  slug: 'best-of-2024',
  summary: 'The year in records',
  title: 'Best of 2024',
  editorState: {
    root: {
      children: [
        { type: 'heading', tag: 'h2', children: [text('Records')] },
        { type: 'paragraph', children: [text('Start with '), text('this one', 1), text('.')] },
        { type: 'image', image: cover },
        { type: 'video', video: video('9') },
        {
          type: 'list',
          listType: 'bullet',
          entries: [
            { type: 'listitem', parentIndex: null },
            { ...text('One more'), parentIndex: 0 },
          ],
        },
      ],
    },
  },
  featuredMedia: [cover],
};

const posts = {
  edges: [
    { node: post },
    { node: { ...post, id: 'p2', slug: 'second-post', title: 'Second Post', summary: null } },
  ],
};

describe('the home page', () => {
  it('shows recommended shows by month, the latest videos and posts', async (t) => {
    // Apple Music has artwork for Wilco, and none for Spoon
    const wilcoArtwork = 'https://is1-ssl.mzstatic.com/image/thumb/wilco/{w}x{h}bb.jpg';
    const withArtwork = { ...wilco, appleMusic: { id: 'am1', artwork: { url: wilcoArtwork } } };
    const withoutArtwork = { ...spoon, appleMusic: null };
    const recommended = {
      edges: [
        show('s1', june14, [withArtwork]),
        show('s2', july4, [withArtwork, withoutArtwork]),
        show('s3', july4, [withoutArtwork], {
          title: 'Fourth of July Jam',
          url: 'https://tickets.example/jam',
        }),
      ],
    };
    const operations = stubGraphQL(t, { App, Home: { videos, posts, shows: recommended } });
    const { status, html, headers } = await page(routes.home.href());
    assert.equal(status, 200);
    assert.match(headers.get('content-type') ?? '', /text\/html/);
    assert.match(html, /<title>Music as it happens\. » High for This<\/title>/);
    assert.match(html, /<html lang="en-US"/);

    // What a search result and a shared link say of the site, under its own address
    assert.match(meta(html, 'description') ?? '', /^Live music in New York City: the shows/);
    assert.equal(meta(html, 'og:description'), meta(html, 'description'));
    assert.equal(canonical(html), 'https://highforthis.com/');
    assert.equal(meta(html, 'og:url'), 'https://highforthis.com/');
    assert.equal(meta(html, 'og:title'), 'High for This');
    assert.equal(meta(html, 'og:site_name'), 'High for This');
    assert.equal(meta(html, 'og:type'), 'website');
    assert.equal(meta(html, 'twitter:site'), undefined);
    assert.equal(meta(html, 'robots'), undefined);
    // The site's own picture, not its latest video's: a link to the home page is one to the site
    assert.equal(meta(html, 'og:image'), 'https://highforthis.com/share.png');
    assert.equal(meta(html, 'og:image:alt'), 'High for This');
    // Who the site is, and where else it is
    const { WebSite, Organization } = structured(html);
    assert.equal(WebSite.name, 'High for This');
    assert.equal(WebSite.url, 'https://highforthis.com/');
    assert.equal(WebSite.inLanguage, 'en-US');
    assert.deepEqual(WebSite.publisher, { '@id': Organization['@id'] });
    assert.equal(Organization.url, 'https://highforthis.com/');
    assert.equal(Organization.logo, 'https://highforthis.com/favicon.png');
    assert.deepEqual(Organization.sameAs, ['https://youtube.com/highforthisnyc']);

    const body = textOf(html);
    assert.match(body, /Recommended Shows .*June 2030 .*14 .*Wilco .*Bowery Ballroom/);
    assert.doesNotMatch(body, /Upcoming/);
    assert.match(body, /July 2030 .*Wilco \/ Spoon .*Fourth of July Jam/);
    // One artist and nothing more is on the artist's page; anything else has a page of its own
    assert.match(link(html, '/artist/wilco') ?? '', /Wilco/);
    assert.match(link(html, '/shows/s2') ?? '', /Wilco \/ Spoon/);
    assert.match(link(html, '/shows/s3') ?? '', /Fourth of July Jam/);

    // Each show has its main artist's picture, the first artist's, or their initials without one
    const picture = /<img [^>]*src="\/img\/am\/is1-ssl\/image\/thumb\/wilco\/96x96bb\.webp"/;
    assert.match(link(html, '/artist/wilco') ?? '', picture);
    assert.match(link(html, '/shows/s2') ?? '', picture);
    assert.match(link(html, '/shows/s3') ?? '', /<span [^>]*aria-hidden="true"[^>]*>S<\/span>/);
    assert.doesNotMatch(link(html, '/shows/s3') ?? '', /<img /);

    // Each video's title is under the section's heading, and so is the featured post's. The
    // page's title is the logo over it, so its h1 says the same for a screen reader.
    assert.match(html, /<h3[^>]*><a [^>]*href="\/video\/video-1"[^>]*>Video 1<\/a><\/h3>/);
    assert.match(html, /<h3[^>]*>Best of 2024<\/h3>/);
    assert.deepEqual(titles(html), ['High for This: Music as it happens.']);
    assert.match(
      body,
      /Latest Posts .*Featured .*Best of 2024 .*The year in records .*Second Post/
    );
    assert.ok(link(html, '/post/best-of-2024'));
    assert.ok(html.includes('/img/u/2024/05/cover-640x0.webp'));

    // The shows are the home page's own, not something every page asks for
    assert.deepEqual(operations.map(({ operationName }) => operationName).sort(), ['App', 'Home']);
    // As many videos as two rows of posters hold at their six across
    assert.deepEqual(operations.find(({ operationName }) => operationName === 'Home')?.variables, {
      first: 12,
    });
    const app = operations.find(({ operationName }) => operationName === 'App')!;
    assert.doesNotMatch(app.query, /shows/);
  });

  it('says so when there are no shows', async (t) => {
    stubGraphQL(t, { App, Home: { videos: null, posts: null, shows: { edges: [] } } });
    const { status, html } = await page(routes.home.href());
    assert.equal(status, 200);
    assert.match(textOf(html), /No recommended shows at this time\./);
  });
});

describe('the frame around every page', () => {
  it('has the navigation, the podcast feed, and a footer with only safe markup', async (t) => {
    stubGraphQL(t, { App, Posts: { posts } });
    const { html } = await page(routes.posts.href());
    for (const href of [
      '/',
      '/podcast',
      '/shows',
      '/videos',
      '/places',
      '/places/eats',
      '/places/drinks',
      '/search',
    ]) {
      assert.ok(link(html, href) !== undefined, `a link to ${href}`);
    }
    assert.match(
      html,
      /<link rel="alternate" type="application\/rss\+xml" href="https:\/\/highforthis\.com\/podcast\.xml" title="The Podcast"/
    );
    assert.ok(html.includes('&copy; 2026 <a href="https://example.com/us">Us</a>alert(1)'));
    assert.doesNotMatch(html, /<script>alert/);
  });

  it('says which section of the menus a page is in, and which page of it', async (t) => {
    stubGraphQL(t, {
      App,
      Posts: { posts },
      Places: { establishments: { edges: [] } },
      Shows: { shows },
    });
    const sections = async (path: string) => {
      const { html } = await page(path);
      return Array.from(
        html.matchAll(/<button [^>]*popovertarget="(music|places)-menu"[^>]*>/g),
        ([button, name]) => [name, button.includes('aria-current="true"')]
      );
    };
    assert.deepEqual(await sections(routes.posts.href()), [
      ['music', false],
      ['places', false],
    ]);
    assert.deepEqual(await sections(routes.es.shows.index.href()), [
      ['music', true],
      ['places', false],
    ]);
    assert.deepEqual(await sections(routes.places.eats.href()), [
      ['music', false],
      ['places', true],
    ]);
    const { html } = await page(routes.places.eats.href());
    // In the header, the phone's menu and the page's own tabs
    const current = html.match(/<a (?=[^>]*aria-current="page")[^>]*>[^<]*/g) ?? [];
    assert.deepEqual(
      current.map((each) => each.split('>')[1]),
      ['Eats', 'Eats', 'Eats']
    );
  });

  // The history's and a video's titles were h2s, and the home page had no heading of its own
  it('titles every page with one h1', async (t) => {
    const nobody = { leaders: [], showStats: [], showTotals: { artists: 0, shows: 0, venues: 0 } };
    stubGraphQL(t, {
      App,
      Posts: { posts },
      Videos: { videos },
      Shows: { shows },
      ShowsHistory: { shows: { ...shows, count: 3, years: [2030] } },
      ShowStats: nobody,
      Venue: { venue: bowery, shows: null, attended: null },
      Podcasts: { podcasts: { edges: [] } },
    });
    const pages = {
      [routes.posts.href()]: 'Posts',
      [routes.videos.href()]: 'Videos',
      [routes.videos.href({ year: '2024' })]: '2024 Videos',
      [routes.shows.index.href()]: 'Recommended Shows',
      [routes.shows.history.href()]: 'Show History',
      [routes.shows.history.href({ year: '2030' })]: 'Show History',
      [routes.shows.stats.href({ entity: 'venue' })]: 'Show Stats',
      [routes.venue.href({ slug: bowery.slug })]: 'Bowery Ballroom',
      [routes.podcast.index.href()]: 'Podcast',
      [routes.search.href()]: 'Search',
      '/no/such/page': 'Yikes! Not Found!',
    };
    for (const [path, title] of Object.entries(pages)) {
      assert.deepEqual(titles((await page(path)).html), [title], path);
    }
  });
});

describe('search', () => {
  const found = (nodes: { id: string }[] = [], count = nodes.length, hasNextPage = false) => ({
    count,
    edges: nodes.map((node) => ({ cursor: `cursor-${node.id}`, node })),
    pageInfo: { hasNextPage },
  });
  const results = (kinds: object = {}) => ({
    search: {
      fuzzy: false,
      artists: found(),
      venues: found(),
      places: found(),
      shows: found(),
      videos: found(),
      posts: found(),
      podcasts: found(),
      ...kinds,
    },
  });
  const asked = (operations: Operation[]) =>
    operations.find(({ operationName }) => operationName === 'Search')?.variables;

  it('is only a box to type in until there is something to look for', async (t) => {
    const operations = stubGraphQL(t, { App });
    for (const path of ['/search', '/search?q=', '/search?q=%20%20']) {
      const { status, html } = await page(path);
      assert.equal(status, 200, path);
      assert.match(html, /<form role="search" action="\/search"/, path);
      assert.match(
        textOf(html),
        /Find artists, venues, places, shows, videos, posts and podcast/,
        path
      );
    }
    assert.equal(asked(operations), undefined);
  });

  it('shows a few of each kind it finds, with a link to the rest', async (t) => {
    const shown = shows.edges.map(({ node }) => node);
    const operations = stubGraphQL(t, {
      App,
      Search: results({ artists: found([wilco]), shows: found(shown, 1234, true) }),
    });
    const { html } = await page('/search?q=+wilco%20%26%20co+');

    assert.deepEqual(asked(operations), {
      query: 'wilco & co',
      artists: 6,
      venues: 6,
      places: 6,
      shows: 6,
      videos: 6,
      posts: 6,
      podcasts: 6,
    });
    assert.match(html, /<title>Search: wilco &amp; co » High for This<\/title>/);
    assert.match(html, /<input type="search" name="q" value="wilco &amp; co"/);
    // A name stays as it's typed
    assert.match(html, /<input type="search"[^>]* autocorrect="off" spellcheck="false"/);
    const body = textOf(html);
    assert.match(body, /1,235 results for “wilco &amp; co”/);
    // A kind nothing was found of has no tab, and no section
    assert.match(body, /All 1,235 Artists 1 Shows 1,234 Artists .*Wilco .*Shows View All , Shows/);
    assert.doesNotMatch(body, /Venues/);
    assert.match(link(html, '/artist/wilco') ?? '', /Wilco/);
    assert.match(link(html, '/shows/s2') ?? '', /Wilco \/ Spoon.*July 4, 2030 · Bowery Ballroom/);
    assert.ok(html.includes('href="/search?q=wilco+%26+co&amp;type=shows"'));
    // There's no end of searches, and what they find is listed on its own
    assert.match(html, /<meta name="robots" content="noindex/);
    assert.equal(canonical(html), undefined);
  });

  it('shows a page of one kind, and only counts the others', async (t) => {
    const operations = stubGraphQL(t, {
      App,
      Search: results({ artists: found([], 1), venues: found([bowery], 40, true) }),
    });
    const { html } = await page('/es/search?q=bowery&type=venues&after=cursor-v0');

    assert.deepEqual(asked(operations), {
      query: 'bowery',
      after: 'cursor-v0',
      artists: 0,
      venues: 24,
      places: 0,
      shows: 0,
      videos: 0,
      posts: 0,
      podcasts: 0,
    });
    assert.match(textOf(html), /41 resultados para “bowery” Todo 41 Artistas 1 Recintos 40 /);
    assert.match(link(html, '/es/venue/bowery-ballroom') ?? '', /Bowery Ballroom/);
    assert.ok(html.includes('href="/es/search?q=bowery&amp;type=venues&amp;after=cursor-v1"'));
  });

  it('says what a place is and where, and opens the places’ page with only it', async (t) => {
    const slice = {
      id: 'e1',
      emoji: '🍕',
      slug: 'slice',
      title: 'Slice',
      type: 'RESTAURANT',
      cuisine: { id: 'c1', name: 'Pizza' },
      neighborhood: { id: 'n1', name: 'Red Hook' },
    };
    const dive = { ...slice, id: 'e2', emoji: '🍸', slug: 'dive', title: 'Dive', type: 'BAR' };
    const places = [slice, { ...dive, cuisine: null, neighborhood: null }];
    stubGraphQL(t, { App, Search: results({ places: found(places) }) });
    const { html } = await page('/es/search?q=slice');
    assert.match(textOf(html), /Todo 2 Lugares 2 Lugares .*Dive\s*Bar/);
    assert.match(
      link(html, '/es/places?place=slice') ?? '',
      /🍕.*Slice.*Restaurante · Pizza · Red Hook/
    );
  });

  it('returns a stale link to the first page in its language, keeping the kind while it has results', async (t) => {
    stubGraphQL(t, {
      App,
      Search: results({ venues: found([], 3) }),
    });
    const later = await page('/fr/search?q=bowery+hall&type=venues&after=cursor-v30');
    assert.equal(later.status, 302);
    assert.equal(later.headers.get('location'), '/fr/search?q=bowery+hall&type=venues');
    const gone = await page('/fr/search?q=bowery+hall&type=artists');
    assert.equal(gone.status, 302);
    assert.equal(gone.headers.get('location'), '/fr/search?q=bowery+hall');
  });

  it('leaves out what it can make nothing of in its address', async (t) => {
    const operations = stubGraphQL(t, { App, Search: results() });
    await page(`/search?q=${'x'.repeat(200)}&type=people&after=cursor-v0`);
    const { query, after, artists } = asked(operations)!;
    assert.deepEqual([String(query).length, after, artists], [100, undefined, 6]);
  });

  it('says when names are only spelled alike, and when nothing is', async (t) => {
    stubGraphQL(t, {
      App,
      Search: ({ query }: { query: string }) =>
        query === 'wiclo' ? results({ fuzzy: true, artists: found([wilco]) }) : results(),
    });
    const close = textOf((await page('/search?q=wiclo')).html);
    assert.match(close, /Nothing matches “wiclo”\. These are the closest names\. .*Wilco/);
    const nothing = textOf((await page('/search?q=xyzzy')).html);
    assert.match(nothing, /Nothing found for “xyzzy”\. Try an artist/);
    assert.doesNotMatch(nothing, /All 0/);
  });

  it('shows what was typed as text, whatever is in it', async (t) => {
    stubGraphQL(t, { App, Search: results() });
    const { html } = await page(`/search?q=${encodeURIComponent('"><script>alert(1)</script>')}`);
    assert.doesNotMatch(html, /<script>alert/);
  });
});

describe("the watch app's pictures", () => {
  it('are the JPEGs the CMS saved beside the crops the watch asks for', async (t) => {
    const stored = new Uint8Array([0xff, 0xd8]);
    const fetched = t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(stored, { headers: { 'content-type': 'image/jpeg' } })
    );
    const response = await router.fetch(new URL('/img/jpeg/440/2026/12/watch-640x0.webp', origin));
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), stored);
    assert.equal(fetched.mock.calls[0].arguments[0], `${storage}/2026/12/watch-640x0-440w.jpg`);
  });
});

describe('stored crops', () => {
  it('sends a crop as it is stored, to keep for good, and caches it', async (t) => {
    const crop = new URL('/img/u/2026/12/cover-640x0.webp', origin);
    const stored = new Uint8Array([1, 2, 3]);
    const fetched = t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(stored, { headers: { 'content-type': 'image/webp' } })
    );
    const response = await router.fetch(crop);
    assert.equal(response.headers.get('content-type'), 'image/webp');
    assert.equal(response.headers.get('content-length'), '3');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), stored);
    assert.equal(fetched.mock.calls[0].arguments[0], `${storage}/2026/12/cover-640x0.webp`);
    const cached = await router.fetch(crop);
    assert.deepEqual(new Uint8Array(await cached.arrayBuffer()), stored);
    assert.equal(fetched.mock.calls.length, 1);
  });

  it("doesn't keep an answer for a crop that is missing, wrong type, or can't be loaded", async (t) => {
    let answer = () => new Response('denied', { status: 403 });
    t.mock.method(globalThis, 'fetch', async () => answer());
    // The bucket's answer for a file it doesn't have
    const missing = await router.fetch(new URL('/img/u/2026/12/missing-640x0.webp', origin));
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get('cache-control'), 'no-store');
    answer = () => new Response('down', { status: 503 });
    const failed = await router.fetch(new URL('/img/u/2026/12/down-640x0.webp', origin));
    assert.equal(failed.status, 502);
    assert.equal(failed.headers.get('cache-control'), 'no-store');
    answer = () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } });
    const wrongType = await router.fetch(new URL('/img/u/2026/12/svg-640x0.webp', origin));
    assert.equal(wrongType.status, 502);
    assert.equal(wrongType.headers.get('cache-control'), 'no-store');
  });

  it('retries an empty crop without caching the empty response', async (t) => {
    const crop = new URL('/img/u/2026/12/empty-640x0.webp', origin);
    let bytes = new Uint8Array(0);
    t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(bytes, { headers: { 'content-type': 'image/webp' } })
    );
    const empty = await router.fetch(crop);
    assert.equal(empty.status, 502);
    assert.equal(empty.headers.get('cache-control'), 'no-store');

    bytes = new Uint8Array([1, 2, 3]);
    const retry = await router.fetch(crop);
    assert.equal(retry.status, 200);
    assert.deepEqual(new Uint8Array(await retry.arrayBuffer()), bytes);
  });

  it('sends the browser to the bucket when a crop exceeds the buffer limit', async (t) => {
    t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response('image', {
          headers: { 'content-type': 'image/webp', 'content-length': String(11 * 1024 * 1024) },
        })
    );
    const response = await router.fetch(new URL('/img/u/2026/12/huge-640x0.webp', origin));
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), `${storage}/2026/12/huge-640x0.webp`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });
});

describe('posts', () => {
  it('lists the published posts', async (t) => {
    const operations = stubGraphQL(t, { App, Posts: { posts } });
    const { status, html } = await page(routes.posts.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Posts » High for This<\/title>/);
    assert.match(meta(html, 'description') ?? '', /^Posts from High for This/);
    assert.equal(canonical(html), 'https://highforthis.com/posts');
    // A section without a photo of its own gets a generated Open Graph card, shown large
    assert.equal(meta(html, 'og:image'), 'https://highforthis.com/og/en/posts.png');
    assert.equal(meta(html, 'og:image:alt'), 'Posts');
    assert.equal(meta(html, 'twitter:card'), 'summary_large_image');
    assert.match(textOf(html), /2 posts Posts /);
    assert.match(link(html, '/post/best-of-2024') ?? '', /Best of 2024/);
    assert.match(link(html, '/post/second-post') ?? '', /Second Post/);
    assert.deepEqual(operations.find((op) => op.operationName === 'Posts')?.variables, {
      first: 50,
    });
  });

  it('preserves dollar signs in a page title', async (t) => {
    stubGraphQL(t, { App, Post: { post: { ...post, title: 'Joey Bada$$' } } });
    const { html } = await page(routes.post.href({ slug: post.slug }));

    assert.ok(html.includes('<title>Joey Bada$$ » High for This</title>'));
  });

  it('shows a post with its body, and describes it for sharing', async (t) => {
    stubGraphQL(t, { App, Post: { post } });
    const { status, html } = await page(routes.post.href({ slug: post.slug }));
    assert.equal(status, 200);
    assert.match(html, /<title>Best of 2024 » High for This<\/title>/);
    assert.match(html, /<h1[^>]*>Best of 2024<\/h1>/);
    // Over its title, the way back to the rest
    assert.match(link(html, '/posts') ?? '', /← Posts/);
    assert.match(html, /<h2[^>]*>Records<\/h2>/);
    assert.match(html, /<p[^>]*>Start with <strong>this one<\/strong>\.<\/p>/);
    assert.match(html, /<li>One more<\/li>/);
    assert.ok(html.includes('<img alt="" src="/img/u/2024/05/cover-640x0.webp"'));
    // The video is in the post: its picture plays it, over its title, which links to its page
    assert.match(html, /<a href="\/video\/video-9" aria-label="Play Video 9"/);
    assert.match(html, /<h3[^>]*><a [^>]*href="\/video\/video-9"[^>]*>Video 9<\/a><\/h3>/);
    // The way to it on YouTube is on that page, and not in what the post says
    assert.doesNotMatch(html, /youtube\.com\/watch/);

    assert.equal(meta(html, 'og:title'), 'Best of 2024');
    assert.equal(meta(html, 'og:type'), 'article');
    assert.equal(meta(html, 'description'), 'The year in records');
    assert.equal(meta(html, 'og:description'), 'The year in records');
    assert.equal(meta(html, 'og:url'), 'https://highforthis.com/post/best-of-2024');
    assert.equal(canonical(html), 'https://highforthis.com/post/best-of-2024');
    // The picture it features, which is wide, so it's shown large
    assert.equal(meta(html, 'og:image'), `${storage}/2024/05/cover-640x0.jpg`);
    assert.equal(meta(html, 'og:image:width'), '640');
    assert.equal(meta(html, 'og:image:height'), '360');
    assert.equal(meta(html, 'twitter:card'), 'summary_large_image');

    // For a search result: what it is, when it was published and by whom, and the way to it
    const { BlogPosting, Organization } = structured(html);
    assert.equal(BlogPosting.headline, 'Best of 2024');
    assert.equal(BlogPosting.description, 'The year in records');
    assert.equal(BlogPosting.datePublished, '2024-12-26T01:00:00.000Z');
    assert.equal(BlogPosting.dateModified, '2024-12-28T15:30:00.000Z');
    assert.equal(BlogPosting.image, `${storage}/2024/05/cover-640x0.jpg`);
    assert.equal(BlogPosting.mainEntityOfPage, 'https://highforthis.com/post/best-of-2024');
    assert.equal(Organization.name, 'High for This');
    assert.deepEqual(BlogPosting.author, { '@id': Organization['@id'] });
    assert.deepEqual(BlogPosting.publisher, { '@id': Organization['@id'] });
    assert.deepEqual(structured(html).BreadcrumbList.itemListElement, [
      { '@type': 'ListItem', position: 1, name: 'Posts', item: 'https://highforthis.com/posts' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Best of 2024',
        item: 'https://highforthis.com/post/best-of-2024',
      },
    ]);
  });

  // Most posts have no summary: they're a year's albums, each under its heading
  it('describes a post without a summary by what it lists, with its first picture', async (t) => {
    const album = {
      type: 'album',
      albumId: '1',
      artistName: 'Bon Iver',
      name: 'SABLE, fABLE',
      album: {
        id: '1',
        artistName: 'Bon Iver',
        cover: 'https://covers.example/sable-640.jpg',
        name: 'SABLE, fABLE',
        url: 'https://music.apple.com/sable',
      },
    };
    const children = [
      album,
      { type: 'heading', tag: 'h3', children: [text('Geese - '), text('Getting Killed', 2)] },
      { type: 'image', image: cover },
      { type: 'paragraph', children: [text(' ')] },
    ];
    const list = { ...post, summary: null, featuredMedia: [], editorState: { root: { children } } };
    stubGraphQL(t, { App, Post: { post: list } });
    const { html } = await page(routes.post.href({ slug: post.slug }));
    assert.equal(meta(html, 'description'), 'Bon Iver – SABLE, fABLE; Geese - Getting Killed');
    // An album's cover is square, so it's shown small
    assert.equal(meta(html, 'og:image'), 'https://covers.example/sable-640.jpg');
    assert.equal(meta(html, 'og:image:alt'), 'Bon Iver – SABLE, fABLE');
    assert.equal(meta(html, 'twitter:card'), 'summary');

    // A post with something to read is described by it, up to about what a search result shows
    const prose = [
      { type: 'heading', tag: 'h2', children: [text('Records')] },
      { type: 'paragraph', children: [text('It was a year of guitars, '), text('again', 1)] },
      { type: 'paragraph', children: [text(`and of ${'very '.repeat(40)}long sentences.`)] },
    ];
    const essay = { ...list, editorState: { root: { children: prose } } };
    stubGraphQL(t, { App, Post: { post: essay } });
    const described = meta((await page(routes.post.href({ slug: post.slug }))).html, 'description');
    assert.match(described ?? '', /^It was a year of guitars, again and of very very .* very…$/);
    assert.ok((described ?? '').length <= 161);
  });

  it('renders nested list items and includes their text in a list-only post’s description', async (t) => {
    const children = [
      {
        type: 'list',
        listType: 'number',
        start: 3,
        entries: [
          { type: 'listitem', parentIndex: null },
          { ...text('First '), parentIndex: 0 },
          { ...text('track', 1), parentIndex: 0 },
          { type: 'listitem', parentIndex: null },
          { type: 'list', listType: 'bullet', parentIndex: 3 },
          { type: 'listitem', parentIndex: 4 },
          { ...text('Second'), parentIndex: 5 },
          { type: 'linebreak', parentIndex: 5 },
          { ...text('track'), parentIndex: 5 },
          { type: 'listitem', parentIndex: null },
          { ...text('Encore'), parentIndex: 9 },
        ],
      },
    ];
    stubGraphQL(t, {
      App,
      Post: { post: { ...post, summary: null, editorState: { root: { children } } } },
    });
    const { html } = await page(routes.post.href({ slug: post.slug }));
    assert.match(
      html,
      /<ol[^>]*start="3"[^>]*><li>First <strong>track<\/strong><ul[^>]*><li>Second<br\s*\/?>track<\/li><\/ul><\/li><li>Encore<\/li><\/ol>/
    );
    const description = 'First track; Second track; Encore';
    assert.equal(meta(html, 'description'), description);
    assert.equal(meta(html, 'og:description'), description);
    assert.equal(structured(html).BlogPosting.description, description);
  });

  it('serves a published post that has no editor state', async (t) => {
    stubGraphQL(t, { App, Post: { post: { ...post, editorState: null } } });
    const { status, html } = await page(routes.post.href({ slug: post.slug }));
    assert.equal(status, 200);
    assert.match(html, /<h1[^>]*>Best of 2024<\/h1>/);
  });

  it('renders and shares the original upload when a post image has no crops', async (t) => {
    const previous = process.env.UPLOADS_URL;
    process.env.UPLOADS_URL = '/media/';
    t.after(() => {
      if (previous === undefined) delete process.env.UPLOADS_URL;
      else process.env.UPLOADS_URL = previous;
    });
    const image = {
      id: 'original',
      destination: '2024/05',
      fileName: 'Live photo.jpg',
      altText: 'Live on stage',
      width: 210,
      height: 140,
      crops: [],
    };
    const editorState = { root: { children: [{ type: 'image', image }] } };
    stubGraphQL(t, { App, Post: { post: { ...post, featuredMedia: [], editorState } } });
    const { html } = await page(routes.post.href({ slug: post.slug }));
    const url = '/media/2024/05/Live%20photo.jpg';
    assert.ok(html.includes(`src="${url}"`));
    assert.equal(meta(html, 'og:image'), 'https://highforthis.com' + url);
    assert.equal(meta(html, 'og:image:width'), '210');
    assert.equal(meta(html, 'og:image:height'), '140');
  });

  it("links a post to this site when the site's address isn't known", async (t) => {
    stubGraphQL(t, { Post: { post } });
    const { status, html } = await page(routes.post.href({ slug: post.slug }));
    assert.equal(status, 200);
    assert.equal(meta(html, 'og:url'), 'http://localhost/post/best-of-2024');
  });

  it("renders the 404 page for a post that doesn't exist", async (t) => {
    stubGraphQL(t, { App, Post: { post: null } });
    const { status, html } = await page(routes.post.href({ slug: 'nope' }));
    assert.equal(status, 404);
    assert.match(html, /Yikes! Not Found!/);
  });
});

describe('artists and venues', () => {
  const attended = {
    edges: [
      {
        node: {
          ...show('s9', { localDate: '2019-03-01', localTime: '20:00' }, [wilco]).node,
          venue: { ...bowery, city: 'New York', state: 'NY' },
        },
      },
    ],
  };

  it('shows an artist with their links, upcoming shows and the shows attended', async (t) => {
    const artist = {
      ...wilco,
      website: 'https://wilcoworld.net',
      appleMusic: {
        id: 'am1',
        url: 'https://music.apple.com/wilco',
        artwork: { url: 'https://art.example/{w}x{h}.jpg' },
      },
    };
    const operations = stubGraphQL(t, { App, Artist: { artist, shows, attended } });
    const { status, html } = await page(routes.artist.href({ slug: 'wilco' }));
    assert.equal(status, 200);
    assert.match(html, /<title>Wilco » High for This<\/title>/);
    // Their next show, and how often we've seen them
    assert.equal(
      meta(html, 'description'),
      "Wilco plays Bowery Ballroom on June 14, 2030. We've seen Wilco once."
    );
    assert.equal(canonical(html), 'https://highforthis.com/artist/wilco');
    assert.equal(meta(html, 'og:image'), 'https://art.example/600x600.jpg');
    assert.equal(meta(html, 'og:image:alt'), 'Wilco');
    assert.equal(meta(html, 'twitter:card'), 'summary');
    assert.deepEqual(structured(html).MusicGroup, {
      '@type': 'MusicGroup',
      name: 'Wilco',
      url: 'https://highforthis.com/artist/wilco',
      image: 'https://art.example/600x600.jpg',
      sameAs: ['https://music.apple.com/wilco', 'https://wilcoworld.net'],
    });
    assert.deepEqual(trailOf(html), [
      ['Shows', 'https://highforthis.com/shows'],
      ['Wilco', 'https://highforthis.com/artist/wilco'],
    ]);
    assert.match(link(html, 'https://wilcoworld.net') ?? '', /Artist Website/);
    assert.match(
      html,
      /<a href="https:\/\/music\.apple\.com\/wilco"[^>]*>Listen on Apple Music →</
    );
    // Twice the picture's size, for a screen with two pixels to a point
    assert.ok(html.includes('src="https://art.example/600x600.jpg"'));
    assert.deepEqual(titles(html), ['Wilco']);
    // The shows coming up and the shows attended, each under a heading with a link to the rest
    const body = textOf(html);
    assert.match(body, /Artist Wilco .*Recommended Shows .*06\/14 .*Wilco .*Bowery Ballroom/);
    assert.match(
      body,
      /Attended .*1 Show we have attended by this artist .*03\/01\/2019 .*New York, NY/
    );
    assert.match(link(html, '/shows') ?? '', /Shows/);
    assert.match(link(html, '/shows/stats/artist') ?? '', /Show Stats/);
    assert.deepEqual(operations.find((op) => op.operationName === 'Artist')?.variables, {
      first: 100,
      slug: 'wilco',
    });
  });

  it('has an artist with a dot in their slug at one address, however it is spelled', async (t) => {
    for (const slug of ['st.-vincent', 'nothing,nowhere.']) {
      const artist = { ...wilco, slug, website: null, appleMusic: null };
      const operations = stubGraphQL(t, { App, Artist: { artist, shows, attended } });
      for (const { artist: route } of [routes, routes.es]) {
        const path = route.href({ slug });
        for (const spelling of [path, path.replaceAll('.', '%2E'), path.replace('%2C', ',')]) {
          const { status, html } = await page(spelling);
          assert.equal(status, 200, spelling);
          assert.equal(canonical(html), `https://highforthis.com${path}`);
        }
      }
      for (const { operationName, variables } of operations) {
        if (operationName === 'Artist') assert.equal(variables.slug, slug);
      }
    }
  });

  it('counts and lists every show attended, past the first page', async (t) => {
    const [first] = attended.edges;
    const later = {
      cursor: 'cursor-s10',
      node: {
        ...first.node,
        id: 's10',
        schedule: { localDate: '2021-06-01', localTime: '20:00' },
      },
    };
    const operations = stubGraphQL(t, {
      App,
      Artist: {
        artist: { ...wilco, website: null, appleMusic: null },
        shows,
        attended: {
          count: 2,
          edges: [{ ...first, cursor: 'cursor-s9' }],
          pageInfo: { hasNextPage: true },
        },
      },
      AttendedShows: { shows: { count: 2, edges: [later], pageInfo: { hasNextPage: false } } },
    });
    const { html } = await page(routes.artist.href({ slug: 'wilco' }));
    assert.match(
      textOf(html),
      /2 Shows we have attended by this artist .*03\/01\/2019 .*06\/01\/2021/
    );
    assert.match(meta(html, 'description') ?? '', /We've seen Wilco 2 times\.$/);
    assert.deepEqual(operations.find((op) => op.operationName === 'AttendedShows')?.variables, {
      after: 'cursor-s9',
      artist: { slug: 'wilco' },
      first: 200,
    });
  });

  it('shows a venue with its address, its map and that it has closed', async (t) => {
    const venue = {
      ...bowery,
      address: '6 Delancey St\nNew York, NY 10002',
      capacity: '575',
      city: 'New York',
      permanentlyClosed: true,
      postalCode: '10002',
      state: 'NY',
      streetAddress: '6 Delancey St',
      website: 'https://boweryballroom.com',
      coordinates: { latitude: 40.72, longitude: -73.99 },
      mapPreviewPath: 'maps/venue/v1/40.72000,-73.99000',
      featuredMedia: [
        {
          id: 'm2',
          destination: '2024/02',
          crops: [{ fileName: 'room-640x0.jpg', height: 427, width: 640 }],
        },
      ],
    };
    const data = { venue, shows, attended };
    stubGraphQL(t, { App, Venue: data });
    const { status, html } = await page(routes.venue.href({ slug: bowery.slug }));
    assert.equal(status, 200);
    assert.match(html, /6 Delancey St<br \/>New York, NY 10002/);
    const body = textOf(html);
    assert.match(body, /Capacity: 575/);
    assert.match(html, /<strong>Capacity:<\/strong> <span[^>]*>575<\/span>/);
    assert.match(body, /Permanently Closed\./);
    assert.ok(html.includes(mapLibrary.script));
    assert.doesNotMatch(html, /maps\.googleapis\.com/);
    assert.match(
      html,
      /<img [^>]*src="[^"]+\/maps\/venue\/v1\/40\.72000%2C-73\.99000\/light\.webp"[^>]*width="300" height="300" alt="Map of Bowery Ballroom"/
    );
    assert.equal(link(html, 'https://openmaptiles.org/'), '© OpenMapTiles');
    assert.equal(
      link(html, 'https://www.openstreetmap.org/copyright'),
      '© OpenStreetMap contributors'
    );
    assert.match(
      html,
      /href="https:\/\/maps\.apple\.com\/\?q=Bowery\+Ballroom&amp;ll=40\.72%2C-73\.99&amp;z=18"[^>]*>Open in Maps →</
    );
    assert.match(link(html, 'https://boweryballroom.com') ?? '', /Venue Website/);
    assert.match(body, /1 Show we have attended at this venue/);
    assert.match(link(html, '/shows/stats/venue') ?? '', /Show Stats/);
    // Where it is, what's next there, and how many shows we've been to there
    assert.equal(
      meta(html, 'description'),
      "Bowery Ballroom in New York, NY. Next: Wilco on June 14, 2030. We've been to one show there."
    );
    assert.equal(canonical(html), 'https://highforthis.com/venue/bowery-ballroom');
    assert.equal(meta(html, 'og:image'), `${storage}/2024/02/room-640x0.jpg`);
    assert.match(
      html,
      /<img [^>]*width="640" height="427" fetchpriority="high" decoding="sync" src="\/img\/u\/2024\/02\/room-640x0\.webp"/
    );
    assert.equal(meta(html, 'twitter:card'), 'summary_large_image');
    assert.deepEqual(structured(html).MusicVenue, {
      '@type': 'MusicVenue',
      name: 'Bowery Ballroom',
      url: 'https://highforthis.com/venue/bowery-ballroom',
      address: {
        '@type': 'PostalAddress',
        streetAddress: '6 Delancey St',
        addressLocality: 'New York',
        addressRegion: 'NY',
        postalCode: '10002',
      },
      geo: { '@type': 'GeoCoordinates', latitude: 40.72, longitude: -73.99 },
      image: `${storage}/2024/02/room-640x0.jpg`,
      maximumAttendeeCapacity: 575,
      sameAs: 'https://boweryballroom.com',
    });
    assert.deepEqual(trailOf(html), [
      ['Shows', 'https://highforthis.com/shows'],
      ['Bowery Ballroom', 'https://highforthis.com/venue/bowery-ballroom'],
    ]);
    // Its shows are all here, so they don't each say where, or link to the page they're on. A
    // screen reader gets each month's year, which the dates leave out.
    assert.match(
      body,
      /Recommended Shows .*June 2030 06\/14 W Wilco July 2030 07\/04 S Fourth of July Jam 07\/04 W/
    );
    assert.equal(link(html, '/venue/bowery-ballroom'), undefined);
  });

  it('opens a venue in Google Maps on Android', async (t) => {
    const venue = {
      ...bowery,
      address: '6 Delancey St\nNew York, NY 10002',
      coordinates: { latitude: 40.72, longitude: -73.99 },
    };
    stubGraphQL(t, { App, Venue: { venue, shows, attended } });
    const response = await router.fetch(
      new Request(new URL(routes.venue.href({ slug: venue.slug }), origin), {
        headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile' },
      })
    );
    const html = await response.text();
    assert.match(
      html,
      /href="https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=Bowery\+Ballroom%2C\+6\+Delancey\+St%2C\+New\+York%2C\+NY\+10002"[^>]*>Open in Maps →</
    );
    assert.doesNotMatch(html, /maps\.apple\.com/);
  });

  it('formats the whole capacity line and Maps link in French', async (t) => {
    const venue = {
      ...bowery,
      capacity: '1,800',
      coordinates: { latitude: 40.72, longitude: -73.99 },
    };
    stubGraphQL(t, { App, Venue: { venue, shows, attended } });
    const { html } = await page(routes.fr.venue.href({ slug: venue.slug }));
    assert.match(html, /<strong>Capacité\u00a0:<\/strong> <span[^>]*>1\u202f800<\/span>/);
    assert.match(html, /Voir sur la carte →/);
  });

  it('shows a venue’s picture at 640 wide, or the size nearest that, or as it was uploaded', async (t) => {
    const crops: Record<string, object[]> = {
      wide: [
        { fileName: 'room-300.jpg', height: 200, width: 300 },
        { fileName: 'room-1024.jpg', height: 683, width: 1024 },
        { fileName: 'room-640.jpg', height: 427, width: 640 },
      ],
      'no-640': [
        { fileName: 'room-300.jpg', height: 200, width: 300 },
        { fileName: 'room-1024.jpg', height: 683, width: 1024 },
      ],
      // Crops are never enlarged, so a narrow upload has none 640 wide
      narrow: [
        { fileName: 'room-150.jpg', height: 150, width: 150 },
        { fileName: 'room-480.jpg', height: 320, width: 480 },
      ],
      uncropped: [],
    };
    stubGraphQL(t, {
      App,
      Venue: ({ slug }: { slug: string }) => ({
        shows: null,
        attended: null,
        venue: {
          ...bowery,
          slug,
          featuredMedia: [
            { id: 'm3', destination: '2024/03', fileName: 'room.jpg', crops: crops[slug] },
          ],
        },
      }),
    });
    const picture = async (slug: string) =>
      (await page(routes.venue.href({ slug }))).html.match(
        /<img [^>]*src="[^"]*\/2024\/03\/([^"]+)"/
      )?.[1];
    assert.equal(await picture('wide'), 'room-640.jpg');
    assert.equal(await picture('no-640'), 'room-1024.jpg');
    assert.equal(await picture('narrow'), 'room-480.jpg');
    assert.equal(await picture('uncropped'), 'room.jpg');
  });

  it('leaves the map out when a venue has no coordinates', async (t) => {
    for (const coordinates of [null, { latitude: 40.72, longitude: null }]) {
      const venue = { ...bowery, coordinates };
      stubGraphQL(t, { App, Venue: { venue, shows: null, attended: null } });
      const { status, html } = await page(routes.venue.href({ slug: bowery.slug }));
      assert.equal(status, 200);
      assert.ok(!html.includes(mapLibrary.script));
      assert.doesNotMatch(html, /\/maps\/venue\//);
      assert.doesNotMatch(html, /maps\.apple\.com/);
    }
  });

  it("starts a venue's map in the dark for a reader whose last page was", async (t) => {
    const coordinates = { latitude: 40.72, longitude: -73.99 };
    const venue = { ...bowery, coordinates, mapPreviewPath: 'maps/venue/v1/40.72000,-73.99000' };
    stubGraphQL(t, { App, Venue: { venue, shows: null, attended: null } });
    const path = routes.venue.href({ slug: bowery.slug });
    // What the browser is sent for: the map that opens a page without a picture, and its preload
    const sent = (html: string) =>
      [...html.matchAll(/(link rel="preload" as="image" href|img src)="[^"]+\/(\w+)\.webp"/g)].map(
        ([, element, theme]) => `${element.split(' ')[0]}: ${theme}`
      );
    assert.deepEqual(sent((await page(path)).html), ['link: light', 'img: light']);
    for (const cookie of ['darkMode=0', 'darkMode=']) {
      const light = await router.fetch(new Request(new URL(path, origin), { headers: { cookie } }));
      assert.deepEqual(sent(await light.text()), ['link: light', 'img: light']);
    }
    // The dark mode switch leaves the cookie, so the light map is never asked for
    const dark = await router.fetch(
      new Request(new URL(path, origin), { headers: { cookie: 'a=b; darkMode=1' } })
    );
    assert.deepEqual(sent(await dark.text()), ['link: dark', 'img: dark']);
  });

  it("preloads and shows the stored picture of a venue's map", async (t) => {
    const coordinates = { latitude: 40.75, longitude: -73.99 };
    const venue = { ...bowery, coordinates, mapPreviewPath: 'maps/venue/v1/40.75000,-73.99000' };
    stubGraphQL(t, { App, Venue: { venue, shows: null, attended: null } });
    const path = routes.venue.href({ slug: venue.slug });
    const base = `${storage}/maps/venue/v1/40.75000%2C-73.99000`;
    for (const theme of ['light', 'dark']) {
      const headers = { cookie: theme === 'dark' ? 'darkMode=1' : '' };
      const response = await router.fetch(new Request(new URL(path, origin), { headers }));
      const html = await response.text();
      const url = `${base}/${theme}.webp`;
      assert.ok(html.includes(`rel="preload" as="image" href="${url}"`));
      assert.ok(html.includes(`<img src="${url}"`));
    }
  });

  it("links to the maps app alone until a venue's map has its picture", async (t) => {
    const coordinates = { latitude: 40.75, longitude: -73.99 };
    const venue = { ...bowery, coordinates, mapPreviewPath: null };
    stubGraphQL(t, { App, Venue: { venue, shows: null, attended: null } });
    const { html } = await page(routes.venue.href({ slug: venue.slug }));
    assert.match(html, /maps\.apple\.com/);
    assert.doesNotMatch(html, /alt="Map of|rel="preload" as="image"/);
  });

  it("renders the 404 page for an artist or a venue that doesn't exist", async (t) => {
    stubGraphQL(t, { App, Artist: { artist: null }, Venue: { venue: null } });
    assert.equal((await page(routes.artist.href({ slug: 'nope' }))).status, 404);
    assert.equal((await page(routes.venue.href({ slug: 'nope' }))).status, 404);
  });
});

describe('videos', () => {
  it('lists videos a page at a time, with a link to the next page', async (t) => {
    const operations = stubGraphQL(t, { App, Videos: { videos } });
    const { status, html } = await page(routes.videos.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Videos » High for This<\/title>/);
    assert.equal(
      meta(html, 'description'),
      "2 live videos from the shows we've been to, newest first."
    );
    assert.equal(canonical(html), 'https://highforthis.com/videos');
    assert.equal(meta(html, 'robots'), undefined);
    assert.match(html, /<h2[^>]*><a [^>]*href="\/video\/video-2"[^>]*>Video 2<\/a><\/h2>/);
    assert.match(textOf(html), /2 videos Videos /);
    assert.match(html, /<select aria-label="Videos by year"[^>]*><option value="">All Years</);
    assert.match(link(html, '?after=cursor-2') ?? '', /Next/);
    assert.equal(link(html, '?before=cursor-1'), undefined);
    // Two rows of posters at their six across
    assert.deepEqual(operations.find((op) => op.operationName === 'Videos')?.variables, {
      first: 12,
    });
  });

  it("lists a year's videos, and pages back through them", async (t) => {
    const operations = stubGraphQL(t, { App, Videos: { videos } });
    const { html } = await page('/videos/2024?before=cursor-9');
    assert.match(html, /<title>2024 » Videos » High for This<\/title>/);
    assert.match(html, /<option value="2024" selected>/);
    assert.deepEqual(operations.find((op) => op.operationName === 'Videos')?.variables, {
      before: 'cursor-9',
      last: 12,
      year: 2024,
    });
    // A later page is for following to its videos, and not for a search result: it's the first
    // page moved along, with no address of its own that lasts
    assert.equal(meta(html, 'robots'), 'noindex, follow');
    assert.equal(canonical(html), undefined);
    assert.equal(meta(html, 'og:url'), undefined);

    const first = await page('/videos/2024');
    assert.equal(meta(first.html, 'robots'), undefined);
    assert.equal(canonical(first.html), 'https://highforthis.com/videos/2024');
    assert.equal(
      meta(first.html, 'description'),
      '2 live videos from the shows we went to in 2024.'
    );
  });

  // The page says there are none, which is nothing for a search result to send anyone to
  it('keeps a year without videos out of search results', async (t) => {
    const none = { ...videos, count: 0, edges: [], years: [2024] };
    stubGraphQL(t, { App, Videos: { videos: none } });
    const { status, html } = await page('/videos/1999');
    assert.equal(status, 200);
    assert.match(textOf(html), /No videos found\./);
    assert.equal(meta(html, 'robots'), 'noindex, follow');
    assert.equal(canonical(html), undefined);
    // Nothing is said of it either: "0 live videos" describes no page
    assert.equal(meta(html, 'description'), undefined);
  });

  // The menu listed every year since the first video, and most of those years have none
  it('offers the years there are videos from, and the one asked for', async (t) => {
    stubGraphQL(t, { App, Videos: { videos: { ...videos, years: [2024, 2019] } } });
    const { html } = await page('/videos/2016');
    const years = [...html.matchAll(/<option value="(\d{4})"/g)].map(([, year]) => year);
    assert.deepEqual(years, ['2024', '2019', '2016']);
    assert.match(html, /<option value="2016" selected>/);

    // A year the menu couldn't have written isn't added: 999 has no page
    const odd = await page('/videos/0999');
    assert.doesNotMatch(odd.html, /<option value="999"/);
  });

  it('shows one video, or the 404 page when there is none', async (t) => {
    stubGraphQL(t, { App, Video: { video: video('1') } });
    const found = await page(routes.video.href({ slug: 'video-1' }));
    assert.equal(found.status, 200);
    assert.match(found.html, /<title>Video 1 » High for This<\/title>/);
    assert.ok(found.html.includes('src="https://i.ytimg.com/vi/1/hq.jpg"'));
    assert.deepEqual(titles(found.html), ['Video 1']);
    assert.match(link(found.html, '/videos') ?? '', /Videos/);
    // YouTube plays some videos only on its own site, so the page has the way there
    assert.match(
      link(found.html, 'https://www.youtube.com/watch?v=youtube-1') ?? '',
      /Watch on YouTube/
    );
    assert.equal(meta(found.html, 'description'), 'Watch Video 1, a video from High for This.');
    assert.equal(canonical(found.html), 'https://highforthis.com/video/video-1');
    assert.equal(meta(found.html, 'og:type'), 'video.other');
    // For a search result: its picture, when it was published and where it plays
    assert.deepEqual(structured(found.html).VideoObject, {
      '@type': 'VideoObject',
      name: 'Video 1',
      description: 'Watch Video 1, a video from High for This.',
      thumbnailUrl: ['https://i.ytimg.com/vi/1/hq.jpg'],
      uploadDate: '2024-11-22T02:10:05Z',
      embedUrl: 'https://www.youtube.com/embed/youtube-1',
      url: 'https://highforthis.com/video/video-1',
    });
    assert.deepEqual(trailOf(found.html), [
      ['Videos', 'https://highforthis.com/videos'],
      ['Video 1', 'https://highforthis.com/video/video-1'],
    ]);

    // On its own page it has the widest picture there is, which a grid has no room for
    const wide = { height: 720, url: 'https://i.ytimg.com/vi/1/maxres.jpg', width: 1280 };
    const sharp = { ...video('1'), thumbnails: [...video('1').thumbnails, wide] };
    stubGraphQL(t, {
      App,
      Video: { video: sharp },
      Videos: { videos: { ...videos, edges: [{ cursor: 'cursor-1', node: sharp }] } },
    });
    const widest = await page(routes.video.href({ slug: 'video-1' }));
    assert.ok(widest.html.includes('src="https://i.ytimg.com/vi/1/maxres.jpg"'));
    // Which is the picture it's shared with, shown large, and the first a search engine is given
    assert.equal(meta(widest.html, 'og:image'), wide.url);
    assert.equal(meta(widest.html, 'twitter:card'), 'summary_large_image');
    assert.deepEqual(structured(widest.html).VideoObject.thumbnailUrl, [
      wide.url,
      'https://i.ytimg.com/vi/1/hq.jpg',
    ]);
    assert.ok(
      (await page(routes.videos.href())).html.includes('src="https://i.ytimg.com/vi/1/hq.jpg"')
    );

    stubGraphQL(t, { App, Video: { video: null } });
    assert.equal((await page(routes.video.href({ slug: 'nope' }))).status, 404);
  });

  it('shows a video in its own shape, and at 16:9 while YouTube has not said', async (t) => {
    const shapeOf = async (aspectRatio: number | null) => {
      stubGraphQL(t, { App, Video: { video: { ...video('1'), aspectRatio } } });
      const { html } = await page(routes.video.href({ slug: 'video-1' }));
      const picture = /<a href="\/video\/video-1" aria-label="Play Video 1"[^>]*>/.exec(html)?.[0];
      return {
        upright: /data-upright/.test(picture ?? ''),
        ratio: Number(/--ratio:\s*([\d.]+)/.exec(picture ?? '')?.[1]),
      };
    };
    assert.deepEqual(await shapeOf(0.5625), { upright: true, ratio: 0.5625 });
    assert.deepEqual(await shapeOf(16 / 9), { upright: false, ratio: 16 / 9 });
    assert.deepEqual(await shapeOf(null), { upright: false, ratio: 16 / 9 });
  });

  it('shows upright videos as posters, and the home page a preview of them', async (t) => {
    const upright = {
      ...videos,
      edges: videos.edges.map((edge) => ({ ...edge, node: { ...edge.node, aspectRatio: 0.5625 } })),
    };
    stubGraphQL(t, { App, Videos: { videos: upright }, Home: { videos: upright, posts: null } });
    const listed = await page(routes.videos.href());
    assert.match(listed.html, /<h2 class="title"><span>Video 2<\/span><\/h2><\/a>/);
    assert.match(link(listed.html, '?after=cursor-2') ?? '', /Next/);

    // Under the section's heading, and without the links to more
    const home = await page(routes.home.href());
    assert.match(home.html, /<h3 class="title"><span>Video 2<\/span><\/h3><\/a>/);
    assert.equal(link(home.html, '?after=cursor-2'), undefined);
    assert.ok(link(home.html, '/videos'));
  });
});

describe('the calendar', () => {
  /** The calendar's days and what's on them, in the order the page has them */
  const daysOf = (html: string) => {
    const table = html.slice(html.indexOf('aria-labelledby="month"'));
    const cells = table.slice(0, table.indexOf('</table>')).matchAll(/<td[^>]*>(.*?)<\/td>/gs);
    return Array.from(cells, ([, cell]) => textOf(`<body>${cell}`).trim());
  };

  it('opens at the month of the next show, with each show on its day', async (t) => {
    stubGraphQL(t, { App, Shows: { shows } });
    const { status, html } = await page(routes.shows.calendar.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Show Calendar » High for This<\/title>/);
    assert.deepEqual(titles(html), ['Show Calendar']);
    assert.deepEqual(trailOf(html), [
      ['Shows', 'https://highforthis.com/shows'],
      ['Calendar', 'https://highforthis.com/shows/calendar'],
    ]);
    assert.match(meta(html, 'description') ?? '', /on a calendar/);
    assert.equal(meta(html, 'robots'), undefined);
    assert.equal(canonical(html), 'https://highforthis.com/shows/calendar');
    assert.match(html, /<a href="\/shows\/calendar" aria-current="page"[^>]*>Calendar<\/a>/);
    assert.match(html, /<a [^>]*href="\/shows"[^>]*aria-current="page"[^>]*>Shows<\/a>/);
    assert.match(textOf(html), /June 2030 July → Sun Mon Tue Wed Thu Fri Sat /);

    // June 1, 2030 is a Saturday, and 30 days fill six weeks
    const days = daysOf(html);
    assert.equal(days.length, 42);
    assert.match(days[0], /May 26$/);
    assert.equal(days[6], '1');
    assert.match(days[19], /14 .*Wilco Bowery Ballroom$/);
    assert.equal(days.filter((day) => day.includes('Wilco Bowery')).length, 1);

    // On a phone the day leads to its shows, in the list under the calendar
    assert.match(html, /<a href="#day-2030-06-14" aria-label="Fri, June 14, 2030: 1 show"[^>]*>/);
    assert.equal(html.match(/<tr id="day-2030-06-14"/g)?.length, 1);
    // The last week goes on into July, with its shows on the days and in the list
    assert.match(days[36], /Jul 1$/);
    assert.match(days[39], /Jul 4 ?Fourth of July Jam Bowery Ballroom/);
    assert.equal(html.match(/<tr id="day-2030-07-04"/g)?.length, 1);
  });

  it('has a page for each later month, up to the one with the last show', async (t) => {
    const september = { localDate: '2030-09-02' };
    const edges = [...shows.edges, show('s4', september, [spoon])];
    stubGraphQL(t, { App, Shows: { shows: { ...shows, edges } } });
    const july = await page(routes.shows.calendar.href({ year: '2030', month: '07' }));
    assert.equal(july.status, 200);
    assert.match(july.html, /<title>Show Calendar: July 2030 » High for This<\/title>/);
    assert.match(meta(july.html, 'robots') ?? '', /noindex/);
    // The month before is the calendar's own page
    assert.match(july.html, /<a href="\/shows\/calendar" rel="prev"[^>]*>← June<\/a>/);
    assert.match(july.html, /<a href="\/shows\/calendar\/2030\/08" rel="next"[^>]*>August →<\/a>/);
    // Two shows at the same time are in their first artists' order, and the day has one place
    assert.match(
      daysOf(july.html).find((day) => day.startsWith('4')) ?? '',
      /Fourth of July Jam Bowery Ballroom Wilco \/ Spoon Bowery Ballroom$/
    );
    assert.equal(july.html.match(/id="day-2030-07-04"/g)?.length, 1);

    const empty = await page(routes.shows.calendar.href({ year: '2030', month: '08' }));
    assert.match(textOf(empty.html), /No recommended shows this month\./);
    const last = await page(routes.shows.calendar.href({ year: '2030', month: '09' }));
    assert.doesNotMatch(last.html, /rel="next"/);
  });

  it('sends a month it has no page for to the calendar, and only a month', async (t) => {
    stubGraphQL(t, { App, Shows: { shows } });
    // The first month's own, one that's over, and one after the last show
    for (const month of ['2030/06', '2024/01', '2030/08']) {
      const response = await page(`/shows/calendar/${month}`);
      assert.equal(response.status, 302, month);
      assert.equal(response.headers.get('location'), '/shows/calendar');
    }
    const spanish = await page(routes.es.shows.calendar.href({ year: '2024', month: '01' }));
    assert.equal(spanish.headers.get('location'), '/es/shows/calendar');
    for (const month of ['2030', '2030/13', '2030/6', '2030-06', 'june/01']) {
      assert.equal((await page(`/shows/calendar/${month}`)).status, 404, month);
    }
  });

  it("starts the week on the language's own first day", async (t) => {
    stubGraphQL(t, { App, Shows: { shows } });
    const spanish = await page(routes.es.shows.calendar.href());
    assert.match(textOf(spanish.html), /Junio de 2030 Julio → Dom Lun Mar Mié Jue Vie Sáb /);
    const french = await page(routes.fr.shows.calendar.href());
    assert.match(textOf(french.html), /Juin 2030 Juillet → Lun\. Mar\. .*Dim\. .*31 mai 1 2 3 /);
    assert.equal(daysOf(french.html).length, 35);
  });

  it('starts this month at the week it is, and a later one at its first', async (t) => {
    t.useFakeTimers({ now: new Date('2030-06-12T16:00:00Z') });
    stubGraphQL(t, { App, Shows: { shows } });
    const { html } = await page(routes.shows.calendar.href());
    const days = daysOf(html);
    assert.equal(days.length, 28);
    assert.deepEqual(days.slice(0, 4), ['9', '10', '11', '12']);
    assert.match(days[5], /14 .*Wilco Bowery Ballroom$/);
    assert.match(html, /<td[^>]* aria-current="date"[^>]*><span[^>]*>12<\/span>/);

    const july = await page(routes.shows.calendar.href({ year: '2030', month: '07' }));
    assert.match(daysOf(july.html)[0], /Jun 30$/);
    assert.deepEqual(daysOf(july.html).slice(1, 3), ['1', '2']);
  });

  it('marks today, and says so when there are no shows at all', async (t) => {
    const today = calendarDate(Date.now()).toString();
    const now = { edges: [show('s1', { localDate: today }, [wilco])], pageInfo: {} };
    stubGraphQL(t, { App, Shows: { shows: now } });
    const { html } = await page(routes.shows.calendar.href());
    assert.equal(html.match(/<td[^>]* aria-current="date"/g)?.length, 1);

    stubGraphQL(t, { App, Shows: { shows: { edges: [], pageInfo: {} } } });
    const none = await page(routes.shows.calendar.href());
    assert.equal(none.status, 200);
    assert.match(textOf(none.html), /No recommended shows at this time/);
    assert.doesNotMatch(none.html, /aria-labelledby="month"/);
  });
});

describe('the map', () => {
  const sphere = {
    id: 'v2',
    name: 'Sphere',
    slug: 'sphere',
    city: 'Las Vegas',
    state: 'NV',
    coordinates: { latitude: 36.12, longitude: -115.16 },
  };
  const ballroom = {
    ...bowery,
    city: 'New York',
    state: 'NY',
    coordinates: { latitude: 40.72, longitude: -73.99 },
  };
  const at = (venue: object, ...args: Parameters<typeof show>) => {
    const edge = show(...args);
    return { ...edge, node: { ...edge.node, venue } };
  };
  const showsDrawing = mapDrawing(
    showsMapSnapshot([
      { ...sphere, shows: [1] },
      { ...ballroom, shows: [1, 2] },
    ])!
  );
  const showsPreviewPath = mapPreviewFolder('shows', showsDrawing);
  const ShowsMap = {
    mapPreview: { drawing: showsDrawing, path: showsPreviewPath },
    shows: {
      edges: [
        at(sphere, 's1', { localDate: '2030-09-02' }, [spoon]),
        at(ballroom, 's2', { localDate: '2030-07-04' }, [wilco]),
        at(ballroom, 's3', { localDate: '2030-06-14' }, [spoon]),
      ],
      pageInfo: {},
    },
  };

  it('lists the venues by area, each with its next show, under the map', async (t) => {
    stubGraphQL(t, { App, ShowsMap });
    const { status, html } = await page(routes.shows.map.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Show Map » High for This<\/title>/);
    assert.deepEqual(titles(html), ['Show Map']);
    assert.deepEqual(trailOf(html), [
      ['Shows', 'https://highforthis.com/shows'],
      ['Map', 'https://highforthis.com/shows/map'],
    ]);
    assert.equal(canonical(html), 'https://highforthis.com/shows/map');
    assert.match(html, /<a href="\/shows\/map" aria-current="page"[^>]*>Map<\/a>/);
    assert.match(
      textOf(html),
      /2 venues .*New York 2 shows Bowery Ballroom New York, NY 2 shows · Next: June 14, 2030 Las Vegas 1 show Sphere Las Vegas, NV 1 show · Next: September 2, 2030/
    );
    assert.match(link(html, '/venue/sphere') ?? '', /Sphere/);
    // A button for each area, the static preview picture, and what the browser draws the map with
    assert.match(textOf(html), /New York \(2\) Las Vegas \(1\)/);
    assert.ok(html.includes(`src="/img/u/${showsPreviewPath}/desktop/light.avif"`));
    // Each screen has its own frame's picture, and is sent no other ahead
    const frames = Object.entries(showsMapFrames).map(([frame, { media }]) => [
      frame,
      media.replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    ]);
    const prefix = `/img/u/${showsPreviewPath}/`;
    const sources = html.matchAll(
      new RegExp(`<source media="([^"]+)" srcset="${prefix}(\\w+)/light\\.avif 2x"`, 'g')
    );
    assert.deepEqual(
      Array.from(sources, ([, media, frame]) => [frame, media]),
      frames
    );
    const preloads = html.matchAll(
      new RegExp(
        `<link rel="preload" as="image" href="${prefix}(\\w+)/light\\.avif[^>]* media="([^"]+)"`,
        'g'
      )
    );
    assert.deepEqual(
      Array.from(preloads, ([, frame, media]) => [frame, media]),
      frames
    );
    assert.equal(link(html, 'https://openmaptiles.org/'), '© OpenMapTiles');
    assert.equal(
      link(html, 'https://www.openstreetmap.org/copyright'),
      '© OpenStreetMap contributors'
    );
    assert.ok(html.includes(mapLibrary.script));
  });

  it('has where to look from for each frame, which is where its preview is drawn from', async (t) => {
    const kings = {
      ...ballroom,
      id: 'v3',
      name: 'Kings Theatre',
      slug: 'kings-theatre',
      coordinates: { latitude: 40.65, longitude: -73.96 },
    };
    const edges = [
      at(ballroom, 's1', { localDate: '2030-06-14' }, [wilco]),
      at(kings, 's2', { localDate: '2030-06-15' }, [spoon]),
    ];
    stubGraphQL(t, { App, ShowsMap: { shows: { edges, pageInfo: {} } } });
    const { html } = await page(routes.shows.map.href());
    for (const frame of SHOWS_MAP_FRAMES) {
      const view = viewOf([-73.99, 40.65, -73.96, 40.72], frame);
      assert.ok(html.includes(`"${frame}":${JSON.stringify(view)}`), frame);
    }
  });

  it('starts the shows map preview in the dark for a reader whose last page was', async (t) => {
    stubGraphQL(t, { App, ShowsMap });
    const path = routes.shows.map.href();
    const light = (await page(path)).html;
    assert.ok(
      light.includes(`rel="preload" as="image" href="/img/u/${showsPreviewPath}/phone/light.avif"`)
    );
    assert.ok(light.includes(`src="/img/u/${showsPreviewPath}/desktop/light.avif"`));

    const dark = await router.fetch(
      new Request(new URL(path, origin), { headers: { cookie: 'darkMode=1' } })
    );
    const darkHtml = await dark.text();
    assert.ok(
      darkHtml.includes(
        `rel="preload" as="image" href="/img/u/${showsPreviewPath}/phone/dark.avif"`
      )
    );
    assert.ok(darkHtml.includes(`src="/img/u/${showsPreviewPath}/desktop/dark.avif"`));
  });

  it('omits a stale or missing shows map preview so MapLibre draws the current pins', async (t) => {
    for (const mapPreview of [null, { drawing: 'stale', path: 'maps/shows/stale' }]) {
      stubGraphQL(t, { App, ShowsMap: { ...ShowsMap, mapPreview } });
      const { html } = await page(routes.shows.map.href());
      assert.doesNotMatch(html, /\/img\/u\/maps\/shows\//);
      assert.doesNotMatch(html, /rel="preload" as="image"/);
      assert.ok(html.includes(mapLibrary.script));
    }
  });

  it("sends a map's stored immutable picture from the uploads bucket", async (t) => {
    const stored = new Uint8Array([1, 2, 3]);
    const fetched = t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(stored, { headers: { 'content-type': 'image/avif' } })
    );
    const path = `/img/u/${showsPreviewPath}/tablet/light.avif`;
    const response = await router.fetch(new URL(path, origin));
    assert.equal(response.headers.get('content-type'), 'image/avif');
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), stored);
    assert.equal(
      fetched.mock.calls[0].arguments[0],
      `${storage}/${showsPreviewPath}/tablet/light.avif`
    );
  });

  it("is in the page's language", async (t) => {
    stubGraphQL(t, { App, ShowsMap });
    const { html } = await page(routes.fr.shows.map.href());
    assert.match(textOf(html), /2 salles .*Prochain : 14 juin 2030/);
    assert.ok(link(html, '/fr/venue/sphere'));
  });

  it("lists a venue that isn't on the map, and has no map without one that is", async (t) => {
    const unplaced = { ...ballroom, coordinates: null };
    const edges = [at(unplaced, 's1', { localDate: '2030-06-14' }, [wilco])];
    stubGraphQL(t, { App, ShowsMap: { shows: { edges, pageInfo: {} } } });
    const { html } = await page(routes.shows.map.href());
    assert.match(textOf(html), /New York 1 show Bowery Ballroom/);
    assert.ok(!html.includes(mapLibrary.script));
  });

  it('says so when there are no shows', async (t) => {
    stubGraphQL(t, { App, ShowsMap: { shows: { edges: [], pageInfo: {} } } });
    const { status, html } = await page(routes.shows.map.href());
    assert.equal(status, 200);
    assert.match(textOf(html), /0 venues .*No recommended shows/);
    assert.ok(!html.includes(mapLibrary.script));
  });
});

describe('the places', () => {
  const pizza = { id: 'c1', emoji: '🍕', name: 'Pizza', slug: 'pizza' };
  const thai = { id: 'c2', emoji: '🍜', name: 'Thai', slug: 'thai' };
  const nolita = { id: 'n1', name: 'Nolita', slug: 'nolita' };
  const redHook = { id: 'n2', name: 'Red Hook', slug: 'red-hook' };
  const place = (type: string, title: string, fields: object = {}) => {
    const slug = title.toLowerCase().replaceAll(' ', '-');
    return {
      cursor: `cursor-${slug}`,
      node: { id: slug, slug, type, title, cuisine: null, neighborhood: null, ...fields },
    };
  };
  const diner = place('RESTAURANT', 'Thai Diner', {
    description: 'Breakfast all day.\nCash or card.',
    emoji: '🍜',
    address: '186 Mott St\nNew York, NY 10012',
    city: 'New York',
    website: 'https://diner.example/',
    coordinates: { latitude: 40.72, longitude: -73.99 },
    cuisine: thai,
    neighborhood: nolita,
  });
  const slice = place('RESTAURANT', 'Slice', {
    website: 'ftp://slice.example/',
    cuisine: pizza,
    neighborhood: redHook,
  });
  const tavern = place('BAR', 'Tavern', {
    city: 'New York',
    coordinates: { latitude: 40.67, longitude: -74.01 },
    neighborhood: redHook,
  });
  const mapOfType = (type?: string): PlacesMap =>
    type === 'RESTAURANT' ? 'eats' : type === 'BAR' ? 'drinks' : 'all';
  const previewFor = (
    map: PlacesMap,
    edges: {
      node: { title: string; city?: string; coordinates?: { latitude: number; longitude: number } };
    }[]
  ) => {
    const snapshot = placesMapSnapshot(
      edges.map(({ node }) => ({
        name: node.title,
        city: node.city,
        coordinates: node.coordinates,
      }))
    );
    if (!snapshot) return null;
    const drawing = mapDrawing(snapshot);
    return { drawing, path: mapPreviewFolder(`places/${map}`, drawing) };
  };
  const answer = (
    map: PlacesMap,
    ...edges: {
      cursor: string;
      node: {
        id: string;
        slug: string;
        type: string;
        title: string;
        city?: string;
        coordinates?: { latitude: number; longitude: number };
      };
    }[]
  ) => ({
    mapPreview: previewFor(map, edges),
    establishments: { edges, pageInfo: {} },
  });
  const Places = ({ type }: { type?: string }) =>
    answer(
      mapOfType(type),
      ...[slice, tavern, diner].filter(({ node }) => !type || node.type === type)
    );
  const allPreviewPath = previewFor('all', [slice, tavern, diner])!.path;
  const eatsPreviewPath = previewFor('eats', [slice, diner])!.path;
  const headings = (html: string) =>
    Array.from(html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g), ([, title]) => title);
  const choices = (html: string, name: string) =>
    Array.from(
      (html.match(new RegExp(`<select name="${name}"[\\s\\S]*?</select>`))?.[0] ?? '').matchAll(
        /<option [^>]*>([^<]*)/g
      ),
      ([, choice]) => choice
    );

  const names = (html: string) =>
    Array.from(html.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g), ([, title]) => title);

  it('has the cuisines and neighborhoods to browse by under a map of them all', async (t) => {
    stubGraphQL(t, { App, Places });
    const { status, html } = await page(routes.places.index.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Places » High for This<\/title>/);
    assert.deepEqual(titles(html), ['Places']);
    assert.equal(canonical(html), 'https://highforthis.com/places');
    assert.equal(meta(html, 'og:image'), 'https://highforthis.com/og/en/places.png');
    // Those with the most places are first
    assert.deepEqual(headings(html), ['Cuisines', 'Neighborhoods']);
    assert.match(
      textOf(html),
      /3 places .*Cuisines\s+🍕 Pizza 1\s+🍜 Thai 1\s+Neighborhoods\s+Red Hook 2\s+Nolita 1\s+View All 3 Places/
    );
    assert.ok(link(html, '/places?cuisine=pizza'));
    assert.ok(link(html, '/places?neighborhood=red-hook'));
    assert.ok(link(html, '/places?view=all'));
    assert.deepEqual(names(html), []);
    // Its picture is of all of them, and a pin's card has what the page doesn't
    assert.ok(html.includes(`src="/img/u/${allPreviewPath}/desktop/light.avif"`));
    assert.ok(
      html.includes(`rel="preload" as="image" href="/img/u/${allPreviewPath}/phone/light.avif"`)
    );
    assert.ok(html.includes('186 Mott St'));
    assert.doesNotMatch(html, /ftp:/);
    // Places without details omit `about` and never serialize dead maps links
    assert.doesNotMatch(html, /"id":"tavern","name":"Tavern"[^}]*"about":/);
  });

  it('lists every place by neighborhood when asked, with those without one last', async (t) => {
    const cart = place('RESTAURANT', 'Cart');
    stubGraphQL(t, { App, Places: answer('all', cart, slice, tavern, diner) });
    const { html } = await page('/places?view=all');
    assert.deepEqual(headings(html), ['Nolita', 'Red Hook', 'Elsewhere']);
    assert.deepEqual(names(html), ['Thai Diner', 'Slice', 'Tavern', 'Cart']);
    assert.match(
      textOf(html),
      /Restaurant · Thai · Nolita 🍜 Thai Diner Breakfast all day\. Cash or card\. 186 Mott St New York, NY 10012 Website →/
    );
    assert.match(html, /Breakfast all day\.<br \/>Cash or card\./);
    assert.ok(link(html, 'https://diner.example/'));
    assert.doesNotMatch(html, /href="ftp:/);
    assert.equal(canonical(html), 'https://highforthis.com/places');
    // Sibling tabs stay in list view while the active tab returns to browse view
    assert.ok(link(html, '/places/eats?view=all'));
    assert.ok(link(html, '/places/drinks?view=all'));
    assert.ok(link(html, '/places'));
    // A filter is of them all too
    const filtered = (await page('/places?view=all&cuisine=pizza')).html;
    assert.deepEqual(headings(filtered), ['Slice']);
  });

  it("lists the places when there's nothing to browse them by", async (t) => {
    stubGraphQL(t, { App, Places: answer('all', place('BAR', 'Dive')) });
    const { html } = await page(routes.places.index.href());
    assert.deepEqual(headings(html), ['Dive']);
    assert.doesNotMatch(html, /view=all/);
  });

  it("uses the page's alphabet for the menus, tied counts and neighborhood groups", async (t) => {
    const nuble = { id: 'n3', name: 'Ñuble', slug: 'nuble' };
    const nunez = { id: 'n4', name: 'Núñez', slug: 'nunez' };
    stubGraphQL(t, {
      App,
      Places: answer(
        'all',
        place('BAR', 'A', { neighborhood: nuble }),
        place('BAR', 'B', { neighborhood: nunez })
      ),
    });
    const { html } = await page('/es/places');
    assert.deepEqual(choices(html, 'neighborhood'), ['Todos los barrios', 'Núñez', 'Ñuble']);
    assert.match(textOf(html), /Barrios\s+Núñez 1\s+Ñuble 1/);
    assert.deepEqual(headings((await page('/es/places?view=all')).html), ['Núñez', 'Ñuble']);
    assert.deepEqual(headings((await page('/places?view=all')).html), ['Ñuble', 'Núñez']);
  });

  it('has the restaurants and the bars on pages of their own', async (t) => {
    stubGraphQL(t, { App, Places });
    const eats = (await page(routes.places.eats.href())).html;
    assert.deepEqual(titles(eats), ['Eats']);
    assert.deepEqual(headings(eats), ['Cuisines', 'Neighborhoods']);
    assert.ok(link(eats, '/places/eats?cuisine=thai'));
    assert.ok(eats.includes(`src="/img/u/${eatsPreviewPath}/desktop/light.avif"`));
    assert.deepEqual(trailOf(eats), [
      ['Places', 'https://highforthis.com/places'],
      ['Eats', 'https://highforthis.com/places/eats'],
    ]);
    const drinks = (await page(routes.es.places.drinks.href())).html;
    assert.deepEqual(titles(drinks), ['Beber']);
    // No bar has a cuisine to pick
    assert.deepEqual(headings(drinks), ['Barrios']);
    assert.ok(link(drinks, '/es/places/drinks?neighborhood=red-hook'));
    assert.deepEqual(choices(drinks, 'cuisine'), []);
    assert.deepEqual(choices(drinks, 'neighborhood'), ['Todos los barrios', 'Red Hook']);
    // Untranslated English descriptions declare lang="en" on translated pages
    const esEats = (await page(`${routes.es.places.eats.href()}?view=all`)).html;
    assert.match(esEats, /<p [^>]*lang="en"[^>]*>Breakfast all day\.<br \/>Cash or card\.<\/p>/);
  });

  it('omits an out-of-date preview after an establishment is added, so MapLibre draws immediately', async (t) => {
    for (const mapPreview of [null, { drawing: 'stale', path: 'maps/places/all/stale' }]) {
      stubGraphQL(t, {
        App,
        Places: { mapPreview, establishments: { edges: [slice, tavern, diner], pageInfo: {} } },
      });
      const { html } = await page(routes.places.index.href());
      assert.doesNotMatch(html, /\/img\/u\/maps\/places\//);
      assert.doesNotMatch(html, /rel="preload" as="image"/);
      assert.ok(html.includes(mapLibrary.script));
    }
  });

  it('filters by cuisine and neighborhood, offering only what the other leaves', async (t) => {
    stubGraphQL(t, { App, Places });
    const { html } = await page('/places?neighborhood=red-hook');
    assert.deepEqual(headings(html), ['Slice', 'Tavern']);
    assert.match(textOf(html), /2 places/);
    assert.deepEqual(choices(html, 'cuisine'), ['All Cuisines', 'Pizza']);
    assert.deepEqual(choices(html, 'neighborhood'), ['All Neighborhoods', 'Nolita', 'Red Hook']);
    assert.match(html, /<option (?=[^>]*value="red-hook")(?=[^>]*selected)/);
    // There's no picture of these, and a search engine has the page without a filter
    assert.doesNotMatch(html, /\/img\/u\/maps\/places\//);
    assert.ok(html.includes(mapLibrary.script));
    assert.equal(meta(html, 'robots')?.includes('noindex'), true);
    // The other kinds' pages keep the filter
    assert.ok(link(html, '/places/drinks?neighborhood=red-hook'));
    assert.match(textOf(html), /Clear Filters/);

    const both = (await page('/places?neighborhood=red-hook&cuisine=pizza')).html;
    assert.deepEqual(headings(both), ['Slice']);
  });

  it('shows one place alone, for a search’s result, with every filter to go on to', async (t) => {
    stubGraphQL(t, { App, Places });
    const { html } = await page('/places?place=thai-diner');
    assert.deepEqual(headings(html), ['Thai Diner']);
    assert.match(textOf(html), /1 place .*Clear Filters/);
    // What it is comes ahead of the map, and only there
    assert.ok(html.indexOf('>Thai Diner</h2>') < html.indexOf(mapLibrary.script));
    assert.equal(html.split('>Thai Diner</h2>').length, 2);
    assert.deepEqual(choices(html, 'cuisine'), ['All Cuisines', 'Pizza', 'Thai']);
    assert.deepEqual(choices(html, 'neighborhood'), ['All Neighborhoods', 'Nolita', 'Red Hook']);
    assert.equal(meta(html, 'robots')?.includes('noindex'), true);

    // One that has gone since leaves the page as it is
    const gone = (await page('/places?place=gone')).html;
    assert.deepEqual(headings(gone), ['Cuisines', 'Neighborhoods']);
  });

  it('leaves out a filter that no place has, and says so when two leave nothing', async (t) => {
    stubGraphQL(t, { App, Places });
    const unknown = (await page('/places?cuisine=gone&neighborhood=')).html;
    assert.deepEqual(headings(unknown), ['Cuisines', 'Neighborhoods']);
    assert.equal(meta(unknown, 'robots'), undefined);

    const nothing = (await page('/places?cuisine=thai&neighborhood=red-hook')).html;
    assert.match(textOf(nothing), /0 places .*No places match these filters\. Clear Filters/);
    assert.ok(!nothing.includes(mapLibrary.script));
    // What's picked is still there to change
    assert.deepEqual(choices(nothing, 'cuisine'), ['All Cuisines', 'Pizza', 'Thai']);
  });

  it('says so when there are none', async (t) => {
    stubGraphQL(t, { App, Places: answer('drinks') });
    const { status, html } = await page(routes.places.drinks.href());
    assert.equal(status, 200);
    assert.match(textOf(html), /0 places .*No places yet/);
    assert.ok(!html.includes(mapLibrary.script));
  });

  it("sends each places map's stored immutable picture from the uploads bucket", async (t) => {
    const fetched = t.mock.method(
      globalThis,
      'fetch',
      async () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/avif' } })
    );
    for (const map of PLACES_MAPS) {
      const path = `/img/u/maps/places/${map}/drawing-1/small/dark.avif`;
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      assert.equal(
        fetched.mock.calls.at(-1)?.arguments[0],
        `${storage}/maps/places/${map}/drawing-1/small/dark.avif`
      );
    }
  });
});

describe('shows', () => {
  it('lists the recommended shows in date order, under their years and months', async (t) => {
    const operations = stubGraphQL(t, { App, Shows: { shows } });
    const { status, html } = await page(routes.shows.index.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Shows » High for This<\/title>/);
    assert.match(meta(html, 'description') ?? '', /^The shows we recommend in New York City/);
    assert.equal(canonical(html), 'https://highforthis.com/shows');
    const body = textOf(html);
    assert.match(body, /Today is \w+, \w+ \d+ Recommended Shows /);
    assert.match(body, /2030 .*June .*06\/14 .*Wilco .*July .*07\/04/);
    // The shows' other pages are a tab away: the history, and the stats
    assert.match(html, /<a href="\/shows" aria-current="page"[^>]*>List<\/a>/);
    assert.match(link(html, '/shows/calendar') ?? '', /Calendar/);
    assert.match(link(html, '/shows/map') ?? '', /Map/);
    assert.match(link(html, '/shows/history') ?? '', /History/);
    assert.match(link(html, '/shows/stats/artist') ?? '', /Stats/);
    assert.deepEqual(operations.find((op) => op.operationName === 'Shows')?.variables, {
      first: 200,
    });
  });

  it("sends the list's old address to the list, for good", async () => {
    const response = await router.fetch(new URL(routes.shows.list.href(), origin));
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('Location'), '/shows');
  });

  // The page was its heading and nothing under it
  it('says so when there are no shows coming up', async (t) => {
    stubGraphQL(t, { App, Shows: { shows: { edges: [], pageInfo: { hasNextPage: false } } } });
    const { status, html } = await page(routes.shows.index.href());
    assert.equal(status, 200);
    assert.match(textOf(html), /No recommended shows at this time\./);
  });

  // The list stopped at its first page, without a word about the rest
  it('lists every show coming up, a page at a time', async (t) => {
    const later = show('s4', { localDate: '2030-08-01', localTime: '20:00' }, [spoon]);
    const operations = stubGraphQL(t, {
      App,
      Shows: ({ after }: { after?: string }) => ({
        shows: after
          ? { edges: [later], pageInfo: { hasNextPage: false } }
          : { ...shows, pageInfo: { hasNextPage: true } },
      }),
    });
    const { html } = await page(routes.shows.index.href());
    assert.match(textOf(html), /July .*07\/04 .*August .*08\/01 .*Spoon/);
    assert.deepEqual(
      operations.filter((op) => op.operationName === 'Shows').map((op) => op.variables),
      [{ first: 200 }, { after: 'cursor-s3', first: 200 }]
    );
  });

  it("counts a year's attended shows, with a link to all of them", async (t) => {
    const history = { ...shows, count: 3, years: [2030, 2029] };
    const operations = stubGraphQL(t, { App, ShowsHistory: { shows: history } });
    const { status, html } = await page(routes.shows.history.href({ year: '2030' }));
    assert.equal(status, 200);
    assert.match(textOf(html), /3 Shows attended in 2030 Show History ← View Full History/);
    assert.equal(meta(html, 'description'), 'The 3 shows we went to in 2030.');
    assert.deepEqual(trailOf(html), [
      ['Shows', 'https://highforthis.com/shows'],
      ['History', 'https://highforthis.com/shows/history'],
      ['2030', 'https://highforthis.com/shows/history/2030'],
    ]);
    assert.equal(canonical(html), 'https://highforthis.com/shows/history/2030');
    assert.ok(link(html, '/shows/history') !== undefined);
    assert.match(html, /<a href="\/shows\/history" aria-current="page"[^>]*>History<\/a>/);
    assert.match(html, /<option value="2030" selected>2030<\/option>/);
    assert.match(html, /<option value="2029">2029<\/option>/);
    assert.deepEqual(operations.find((op) => op.operationName === 'ShowsHistory')?.variables, {
      first: 50,
      year: 2030,
    });

    const all = await page(routes.shows.history.href());
    assert.match(textOf(all.html), /3 Shows we have attended Show History /);
    assert.equal(
      meta(all.html, 'description'),
      "Every show we've been to, newest first: 3 shows since 2029."
    );
    assert.doesNotMatch(textOf(all.html), /View Full History/);
    // The menu is of years, so it says what of for a screen reader
    assert.match(all.html, /<select aria-label="Shows by year"[^>]*><option value="">All Years</);
    assert.doesNotMatch(all.html, /<option[^>]* selected/);
  });

  // The history comes newest first, as GraphQL answers it, and the next page follows the last show
  const history = {
    edges: [shows.edges[2], shows.edges[1], shows.edges[0]],
    pageInfo: { hasNextPage: true },
  };
  const historyOperation = (operations: Operation[], name: string) =>
    operations.filter((op) => op.operationName === name).at(-1);

  // 50 at a time, so the page doesn't load every show we've been to at once
  it('lists the shows we have been to newest first, and loads more as they scroll', async (t) => {
    const operations = stubGraphQL(t, {
      App,
      ShowsHistory: { shows: { ...history, count: 120, years: [2030] } },
    });
    const { html } = await page(routes.shows.history.href());
    assert.match(
      textOf(html),
      /2030 .*07\/04 .*Fourth of July Jam .*07\/04 .*Wilco \/ Spoon .*06\/14 .*Wilco/
    );
    // One table, with one frame for the next page and a link without JavaScript.
    assert.equal(html.match(/<table\b/g)?.length, 1);
    assert.equal(html.match(/Fourth of July Jam/g)?.length, 1);
    assert.match(link(html, '/shows/history?after=cursor-s1') ?? '', /More Shows/);
    assert.ok(html.includes(`"/shows/history/page?after=cursor-s1&previous=2030"`));
    assert.equal(html.match(/"status":"lazy"/g)?.length, 1);

    assert.equal(canonical(html), 'https://highforthis.com/shows/history');
    assert.equal(meta(html, 'robots'), undefined);

    // The page that link goes to goes on from one show, so it's kept out of search results
    const later = await page(`${routes.shows.history.href()}?after=cursor-s1`);
    assert.deepEqual(historyOperation(operations, 'ShowsHistory')?.variables, {
      after: 'cursor-s1',
      first: 50,
    });
    assert.equal(meta(later.html, 'robots'), 'noindex, follow');
    assert.equal(canonical(later.html), undefined);
  });

  it('describes a history of one show in the singular', async (t) => {
    stubGraphQL(t, {
      App,
      ShowsHistory: {
        shows: {
          ...history,
          count: 1,
          years: [2030],
          edges: history.edges.slice(0, 1),
          pageInfo: { hasNextPage: false },
        },
      },
    });
    const { html } = await page(routes.shows.history.href());
    assert.equal(meta(html, 'description'), 'The show we went to in 2030.');
  });

  it('keeps a year we went to nothing in out of search results', async (t) => {
    const none = { edges: [], pageInfo: { hasNextPage: false }, count: 0, years: [2030] };
    stubGraphQL(t, { App, ShowsHistory: { shows: none } });
    const { status, html } = await page(routes.shows.history.href({ year: '1950' }));
    assert.equal(status, 200);
    assert.equal(meta(html, 'robots'), 'noindex, follow');
    assert.equal(canonical(html), undefined);
    assert.equal(meta(html, 'description'), undefined);
  });

  it("answers a frame's next page with only its shows, which go on from the page before", async (t) => {
    const operations = stubGraphQL(t, { App, ShowsHistoryPage: { shows: history } });
    const rows = await page(`${routes.shows.historyPage.href()}?after=cursor-s0&previous=2030`);
    assert.equal(rows.status, 200);
    assert.match(rows.html, /<!--\s*rmx:flush fragment\s*-->/);
    // Part of a page, and nothing for a search result to open
    assert.equal(rows.headers.get('x-robots-tag'), 'noindex');
    // A table of its own, under the page before's: the rows' styles come in a head, after which
    // the template Remix parses a frame in wouldn't keep rows that weren't in a table. Being a
    // table, it names its columns for a screen reader, in a row that takes no room.
    assert.match(
      rows.html,
      /<\/head><table[^>]*><thead[^>]*><tr>(<th scope="col"[^>]*><span[^>]*>(Date|Show|Venue)<\/span><\/th>){3}<\/tr><\/thead><tbody><tr/
    );
    assert.doesNotMatch(rows.html, /<html|<body|<title/);
    // The page before ended in 2030, so these rows go on under that year's heading
    assert.doesNotMatch(textOf(`<body>${rows.html}`), /2030/);
    assert.match(textOf(`<body>${rows.html}`), /Fourth of July Jam .*Wilco \/ Spoon .*Wilco/);
    assert.ok(rows.html.includes(`"/shows/history/page?after=cursor-s1&previous=2030"`));
    // Rows for a frame in a page that has the site's settings already
    assert.deepEqual(
      operations.map((op) => op.operationName),
      ['ShowsHistoryPage']
    );
    assert.deepEqual(operations[0].variables, { after: 'cursor-s0', first: 50 });

    const year = await page(`${routes.shows.historyPage.href({ year: '2030' })}?after=cursor-s0`);
    assert.equal(year.status, 200);
    assert.match(textOf(`<body>${year.html}`), /2030 .*Fourth of July Jam .*Wilco/);
    assert.ok(year.html.includes(`"/shows/history/2030/page?after=cursor-s1&previous=`));
    assert.deepEqual(historyOperation(operations, 'ShowsHistoryPage')?.variables, {
      after: 'cursor-s0',
      first: 50,
      year: 2030,
    });

    for (const path of [
      '/shows/history/page/table?after=cursor-s0',
      '/shows/history/20x4/page?after=cursor-s0',
      '/shows/history/page',
    ]) {
      assert.equal((await page(path)).status, 404, path);
    }
  });

  // The stats: the leaders with their artwork and dates, everyone's counts, and the totals
  const showTotals = { artists: 249, firstLocalDate: '2005-10-07', shows: 458, venues: 65 };
  const seen = { firstLocalDate: '2009-07-04', lastLocalDate: '2025-06-21' };
  const artist = (name: string) => ({
    id: name,
    name,
    slug: name.toLowerCase().replace(/\W+/g, '-'),
  });
  const stat = (count: number, entity: { name: string }) => ({ count, entity });
  const artwork = {
    id: 'am-1',
    artwork: {
      bgColor: '1c160c',
      textColor1: 'eae9ed',
      textColor2: 'cdcdcf',
      url: 'https://is1-ssl.mzstatic.com/image/thumb/{w}x{h}bb.jpg',
    },
  };
  // The leaders, as ShowStats asks for them, from everyone's counts
  const leadersOf = (stats: ReturnType<typeof stat>[]) =>
    stats.map(({ count, entity }, index) => ({
      count,
      ...seen,
      entity: { ...entity, appleMusic: index === 0 ? artwork : null },
    }));

  it('formats counts on both the podium and leaderboard in French', async (t) => {
    const everyone = [
      stat(2345, wilco),
      stat(1800, spoon),
      stat(1700, artist('Low')),
      stat(1234, artist('Bedhead')),
    ];
    stubGraphQL(t, {
      App,
      ShowStats: { leaders: leadersOf(everyone), showStats: everyone, showTotals },
    });
    const { html } = await page(routes.fr.shows.stats.href({ entity: 'artist' }));
    assert.match(html, />2\u202f345</);
    assert.match(html, />1\u202f234</);
  });

  it('puts the artists we have seen most on a podium, then ranks the rest of the leaders', async (t) => {
    // In GraphQL's order: most first, and a tie by name
    const everyone = [
      stat(12, wilco),
      stat(9, artist('Low')),
      stat(9, spoon),
      stat(7, artist('Bedhead')),
      stat(7, artist('Yo La Tengo')),
      stat(2, artist('Spiritualized')),
    ];
    const operations = stubGraphQL(t, {
      App,
      ShowStats: { leaders: leadersOf(everyone), showStats: everyone, showTotals },
    });
    const { status, html } = await page(routes.shows.stats.href({ entity: 'artist' }));
    assert.equal(status, 200);
    assert.match(html, /<title>Show Stats: Artists » High for This<\/title>/);
    assert.deepEqual(trailOf(html)?.at(-1), [
      'Show Stats: Artists',
      'https://highforthis.com/shows/stats/artist',
    ]);
    assert.equal(
      meta(html, 'description'),
      "The artists we've seen live, ranked by number of shows."
    );
    const body = textOf(html);
    assert.match(body, /Show Stats .*Shows 458 Artists 249 Venues 65 Since 2005/);
    // The winner wears its artwork's colors, in front of its rank
    assert.match(html, /style="--bg: #1c160c; --fg: #eae9ed; --fg2: #cdcdcf;/);
    assert.ok(html.includes('src="/img/am/is1-ssl/image/thumb/440x440bb.webp"'));
    assert.match(body, /Number 1 Wilco 12 shows 2009–2025 .*Number 2 Low 9 shows/);
    // Spoon ties Low, and the leaderboard's ties share a rank too. Without artwork, a place has
    // initials.
    assert.match(
      body,
      /Number 2 Spoon 9 shows .*Most Seen .*Number 4 4 B Bedhead .*Number 4 4 YLT Yo La Tengo/
    );
    assert.match(body, /Number 6 6 S Spiritualized 2009–2025 2 shows/);
    assert.doesNotMatch(body, /Also on the Bill/);
    assert.ok(link(html, '/artist/wilco') !== undefined);
    assert.match(html, /<a href="\/shows\/stats\/artist" aria-current="page"[^>]*>Artists<\/a>/);
    assert.match(link(html, '/shows/stats/venue') ?? '', /Venues/);
    // Among the shows' pages, with the history a tab away
    assert.match(html, /<a href="\/shows\/stats\/artist" aria-current="page"[^>]*>Stats<\/a>/);
    assert.match(link(html, '/shows/history') ?? '', /History/);
    assert.deepEqual(operations.find((op) => op.operationName === 'ShowStats')?.variables, {
      entity: 'ARTIST',
      leaders: 20,
    });
  });

  it('bills the artists past the leaderboard like a festival poster, by count', async (t) => {
    // Eighteen bands seen four times would run past the leaderboard's twenty places
    const bands = Array.from({ length: 18 }, (_, index) => stat(4, artist(`Band ${index + 1}`)));
    const everyone = [
      stat(12, wilco),
      stat(9, spoon),
      stat(9, artist('Low')),
      ...bands,
      stat(2, artist('Bedhead')),
      stat(1, artist('Yo La Tengo')),
    ];
    stubGraphQL(t, {
      App,
      ShowStats: { leaders: leadersOf(everyone.slice(0, 20)), showStats: everyone, showTotals },
    });
    const body = textOf((await page(routes.shows.stats.href({ entity: 'artist' }))).html);
    assert.doesNotMatch(body, /Most Seen/);
    assert.match(
      body,
      /Also on the Bill 4 Times Band 1 ★ Band 2 .*Band 18 Twice Bedhead Once Yo La Tengo/
    );
  });

  it("gives a venue's place its initials and where it is", async (t) => {
    const garden = {
      id: 'v2',
      city: 'New York',
      name: 'Madison Square Garden',
      slug: 'msg',
      state: 'NY',
    };
    stubGraphQL(t, {
      App,
      ShowStats: {
        leaders: [{ count: 42, ...seen, entity: garden }],
        showStats: [{ count: 42, entity: garden }],
        showTotals,
      },
    });
    const { html } = await page(routes.shows.stats.href({ entity: 'venue' }));
    assert.equal(meta(html, 'description'), "The venues we've visited, ranked by number of shows.");
    assert.match(textOf(html), /MSG Number 1 Madison Square Garden New York, NY 42 shows/);
    assert.match(html, /<a href="\/shows\/stats\/venue" aria-current="page"[^>]*>Venues<\/a>/);
    assert.ok(link(html, '/venue/msg') !== undefined);
  });

  it('shows a show with its artists, its venue and where to get tickets', async (t) => {
    const { node } = shows.edges[2];
    stubGraphQL(t, { App, Show: { show: { ...node, artists: [{ ...spoon, appleMusic: null }] } } });
    const { status, html } = await page(routes.shows.show.href({ id: 's3' }));
    assert.equal(status, 200);
    // With where and when, which tell it from the same bill on another night
    assert.match(
      html,
      /<title>Fourth of July Jam at Bowery Ballroom, July 4, 2030 » High for This<\/title>/
    );
    assert.equal(
      meta(html, 'description'),
      'Fourth of July Jam at Bowery Ballroom on July 4, 2030 at 7:30 PM.'
    );
    assert.match(
      textOf(html),
      /Thu, July 4, 2030 · 7:30 PM Fourth of July Jam Spoon → Bowery Ballroom Event Website/
    );
    assert.deepEqual(titles(html), ['Fourth of July Jam']);
    assert.match(link(html, '/artist/spoon') ?? '', /Spoon →/);
    assert.match(link(html, '/venue/bowery-ballroom') ?? '', /Bowery Ballroom/);
    assert.match(link(html, 'https://tickets.example/jam') ?? '', /Event Website/);
  });

  it('says when and where a show is, who plays it and where its tickets are, for a search result', async (t) => {
    const venue = {
      ...bowery,
      city: 'New York',
      postalCode: '10002',
      state: 'NY',
      streetAddress: '6 Delancey St',
      website: 'https://boweryballroom.com',
      coordinates: { latitude: 40.72, longitude: -73.99 },
    };
    const artist = {
      ...wilco,
      website: 'https://wilcoworld.net',
      appleMusic: {
        id: 'am1',
        url: 'https://music.apple.com/wilco',
        artwork: { url: 'https://art.example/{w}x{h}.jpg' },
      },
    };
    const node = {
      ...shows.edges[0].node,
      artists: [artist],
      url: 'https://tickets.example/wilco',
      venue,
    };
    stubGraphQL(t, { App, Show: { show: node } });
    const { html } = await page(routes.shows.show.href({ id: 's1' }));
    assert.match(html, /<title>Wilco at Bowery Ballroom, June 14, 2030 » High for This<\/title>/);
    assert.equal(
      meta(html, 'description'),
      'Wilco at Bowery Ballroom, New York, NY on June 14, 2030 at 8:00 PM.'
    );
    assert.equal(canonical(html), 'https://highforthis.com/shows/s1');
    assert.equal(meta(html, 'og:image'), 'https://art.example/600x600.jpg');

    assert.deepEqual(structured(html).MusicEvent, {
      '@type': 'MusicEvent',
      name: 'Wilco',
      description: 'Wilco at Bowery Ballroom, New York, NY on June 14, 2030 at 8:00 PM.',
      url: 'https://highforthis.com/shows/s1',
      // The time on the venue's clock, which is what a listing gives
      startDate: '2030-06-14T20:00',
      eventStatus: 'https://schema.org/EventScheduled',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      location: {
        '@type': 'MusicVenue',
        name: 'Bowery Ballroom',
        url: 'https://highforthis.com/venue/bowery-ballroom',
        address: {
          '@type': 'PostalAddress',
          streetAddress: '6 Delancey St',
          addressLocality: 'New York',
          addressRegion: 'NY',
          postalCode: '10002',
        },
        geo: { '@type': 'GeoCoordinates', latitude: 40.72, longitude: -73.99 },
        sameAs: 'https://boweryballroom.com',
      },
      performer: [
        {
          '@type': 'MusicGroup',
          name: 'Wilco',
          url: 'https://highforthis.com/artist/wilco',
          sameAs: ['https://music.apple.com/wilco', 'https://wilcoworld.net'],
        },
      ],
      image: 'https://art.example/600x600.jpg',
      offers: { '@type': 'Offer', url: 'https://tickets.example/wilco' },
    });
    assert.deepEqual(trailOf(html), [
      ['Shows', 'https://highforthis.com/shows'],
      ['Wilco at Bowery Ballroom', 'https://highforthis.com/shows/s1'],
    ]);

    // A show whose exact start is known says how far the venue's clock is from UTC then
    const exact = { ...june14, startsAt: Date.UTC(2030, 5, 15, 0) };
    stubGraphQL(t, { App, Show: { show: { ...node, schedule: exact } } });
    const timed = await page(routes.shows.show.href({ id: 's1' }));
    assert.equal(structured(timed.html).MusicEvent.startDate, '2030-06-14T20:00-04:00');
  });

  it('displays the advertised venue clock during a New York gap and omits unannounced times', async (t) => {
    const { node } = shows.edges[2];
    for (const localTime of ['02:30', null]) {
      stubGraphQL(t, {
        App,
        Show: { show: { ...node, schedule: { localDate: '2026-03-08', localTime } } },
      });
      const { html } = await page(routes.shows.show.href({ id: node.id }));
      assert.match(
        textOf(html),
        localTime ? /March 8, 2026 · 2:30 AM Fourth/ : /March 8, 2026 Fourth/
      );
    }
  });

  it('shows a show whose artists have all been deleted', async (t) => {
    const { node } = shows.edges[0];
    stubGraphQL(t, { App, Show: { show: { ...node, artists: [] } } });
    const { status, html } = await page(routes.shows.show.href({ id: 's1' }));
    assert.equal(status, 200);
    assert.match(html, /<title>Bowery Ballroom, June 14, 2030 » High for This<\/title>/);
    assert.equal(meta(html, 'description'), 'Bowery Ballroom on June 14, 2030 at 8:00 PM.');
    // It goes by where it is, which it says once
    assert.match(textOf(html), /Fri, June 14, 2030 · 8:00 PM Bowery Ballroom High for This/);
    assert.deepEqual(titles(html), ['Bowery Ballroom']);
    assert.match(link(html, '/venue/bowery-ballroom') ?? '', /Bowery Ballroom/);
  });
});

const episode = {
  id: 'e1',
  date: Date.UTC(2024, 0, 5, 17),
  description: 'First line\nSecond line',
  title: 'Episode One',
  audio: {
    id: 'a1',
    destination: '2024/01',
    duration: 307.4,
    fileName: 'one.mp3',
    fileSize: 4_915_200,
    mimeType: 'audio/mpeg',
  },
  image: null,
};

describe('the podcast', () => {
  it('lists every episode under what the podcast is about', async (t) => {
    const operations = stubGraphQL(t, {
      App,
      Podcasts: { podcasts: { edges: [{ node: episode }] } },
    });
    const { status, html } = await page(routes.podcast.index.href());
    assert.equal(status, 200);
    assert.match(html, /<title>Podcast: The Podcast » High for This<\/title>/);
    assert.match(textOf(html), /The Podcast · 1 episode Podcast Talking about shows .*Episode One/);
    assert.match(link(html, '/podcast/e1') ?? '', /First line<br \/>Second line/);
    assert.match(
      html,
      /<a href="https:\/\/podcasts\.apple\.com[^>]*>Listen on Apple Podcasts<\/a>/
    );
    assert.match(html, /<a href="https:\/\/open\.spotify\.com[^>]*>Listen on Spotify<\/a>/);
    assert.equal(meta(html, 'description'), 'Talking about shows');
    assert.equal(meta(html, 'og:image'), `${storage}/2024/01/podcast.jpg`);
    assert.equal(meta(html, 'og:url'), 'https://highforthis.com/podcast');
    assert.equal(canonical(html), 'https://highforthis.com/podcast');
    assert.deepEqual(structured(html).PodcastSeries, {
      '@type': 'PodcastSeries',
      name: 'The Podcast',
      description: 'Talking about shows',
      url: 'https://highforthis.com/podcast',
      image: `${storage}/2024/01/podcast.jpg`,
      webFeed: 'https://highforthis.com/podcast.xml',
    });
    // Asking for no page size answered 10, which left out the first episode
    assert.deepEqual(operations.find((op) => op.operationName === 'Podcasts')?.variables, {
      first: 1000,
    });
  });

  it('names the podcast links in the language the reader chose', async (t) => {
    stubGraphQL(t, { App, Podcasts: { podcasts: { edges: [{ node: episode }] } } });
    const { html } = await page(routes.fr.podcast.index.href());
    assert.match(textOf(html), /Écouter sur Apple Podcasts Écouter sur Spotify/);
  });

  it("leaves the podcast's name out of the title when it is the site's", async (t) => {
    stubGraphQL(t, {
      App: { ...App, podcastSettings: { ...App.podcastSettings, title: 'High for This' } },
      Podcasts: { podcasts: { edges: [{ node: episode }] } },
    });
    const { html } = await page(routes.podcast.index.href());
    assert.match(html, /<title>Podcast » High for This<\/title>/);
    assert.equal(meta(html, 'og:title'), 'Podcast');
    assert.equal(structured(html).PodcastSeries.name, 'High for This');
  });

  it('plays an episode', async (t) => {
    stubGraphQL(t, { App, Podcast: { podcast: episode } });
    const { status, html } = await page(routes.podcast.show.href({ id: 'e1' }));
    assert.equal(status, 200);
    assert.match(html, /<title>Episode One » High for This<\/title>/);
    assert.deepEqual(titles(html), ['Episode One']);
    assert.match(link(html, '/podcast') ?? '', /Podcast/);
    assert.ok(html.includes(`<audio src="${storage}/2024/01/one.mp3" controls`));
    assert.equal(meta(html, 'og:url'), 'https://highforthis.com/podcast/e1');
    // Its description on one line
    assert.equal(meta(html, 'description'), 'First line Second line');
    assert.deepEqual(structured(html).PodcastEpisode, {
      '@type': 'PodcastEpisode',
      name: 'Episode One',
      description: 'First line Second line',
      url: 'https://highforthis.com/podcast/e1',
      datePublished: '2024-01-05T17:00:00.000Z',
      associatedMedia: {
        '@type': 'AudioObject',
        contentUrl: `${storage}/2024/01/one.mp3`,
        duration: 'PT307S',
      },
      partOfSeries: {
        '@type': 'PodcastSeries',
        name: 'The Podcast',
        description: 'Talking about shows',
        url: 'https://highforthis.com/podcast',
        webFeed: 'https://highforthis.com/podcast.xml',
      },
    });
    assert.deepEqual(trailOf(html), [
      ['Podcast', 'https://highforthis.com/podcast'],
      ['Episode One', 'https://highforthis.com/podcast/e1'],
    ]);
  });

  it('serves its feed as XML', async (t) => {
    const podcastSettings = {
      ...App.podcastSettings,
      category: 'Music',
      copyrightText: '&#xA9; 2026',
      explicit: 'no',
      generator: 'High for This',
      itunesEmail: 'podcast@highforthis.test',
      itunesName: 'High for This',
      language: 'en-us',
      managingEditor: 'podcast@highforthis.test',
    };
    const operations = stubGraphQL(t, {
      PodcastFeed: {
        podcasts: { edges: [{ node: episode }] },
        podcastSettings,
        siteSettings: { siteUrl: 'https://highforthis.com' },
      },
    });
    const { status, html: xml, headers } = await page(routes.podcastFeed.href());
    assert.equal(status, 200);
    assert.equal(headers.get('content-type'), 'application/xml');
    assert.equal(headers.get('cache-control'), 'public, max-age=3600');
    assert.match(xml, /^<\?xml version="1\.0" encoding="utf-8"\?>\s*<rss /);
    assert.match(xml, /<item>\s*<title>Episode One<\/title>/);
    assert.ok(xml.includes(`<enclosure url="${storage}/2024/01/one.mp3" type="audio/mpeg"`));
    // Every episode, where asking for no page size answered only the latest 10
    assert.deepEqual(operations[0].variables, { first: 1000 });
  });
});

describe('what a search engine finds', () => {
  it('keeps a page under its own path, whatever a link adds to it', async (t) => {
    stubGraphQL(t, { App, Shows: { shows } });
    const { html } = await page(`${routes.shows.index.href()}?utm_source=newsletter&fbclid=abc`);
    assert.equal(canonical(html), 'https://highforthis.com/shows');
    assert.equal(meta(html, 'og:url'), 'https://highforthis.com/shows');
  });

  it("gives a page that isn't there nothing to be found or shared by", async (t) => {
    stubGraphQL(t, { App });
    const { status, html } = await page('/no/such/page');
    assert.equal(status, 404);
    assert.match(html, /<title>Not Found » High for This<\/title>/);
    assert.equal(canonical(html), undefined);
    assert.equal(meta(html, 'description'), undefined);
    assert.equal(meta(html, 'og:title'), undefined);
    assert.doesNotMatch(html, /application\/ld\+json/);
  });

  it("serves the site's picture and its sections' cards at the size their pages declare", async (t) => {
    stubGraphQL(t, {
      App,
      Home: { videos, posts, shows },
      Posts: { posts },
      Shows: { shows },
    });

    for (const [path, expectedPathname] of [
      [routes.home.href(), '/share.png'],
      [routes.posts.href(), '/og/en/posts.png'],
      [routes.es.shows.index.href(), '/og/es/shows.png'],
    ] as const) {
      const { html } = await page(path);
      const picture = new URL(meta(html, 'og:image') ?? '');
      assert.equal(picture.pathname, expectedPathname, path);
      const response = await router.fetch(new URL(picture.pathname, origin));
      assert.equal(response.status, 200, picture.pathname);
      assert.equal(response.headers.get('content-type'), 'image/png', picture.pathname);
      // A PNG says its width and height at the start of its first chunk
      const file = new DataView(await response.arrayBuffer());
      assert.equal(String(file.getUint32(16)), meta(html, 'og:image:width'), picture.pathname);
      assert.equal(String(file.getUint32(20)), meta(html, 'og:image:height'), picture.pathname);
    }
  });

  it('serves home-screen icons, the web app manifest, and theme-color metadata', async (t) => {
    stubGraphQL(t, { App, Home: { videos, posts, shows } });
    const { html } = await page(routes.home.href());
    assert.equal(meta(html, 'theme-color'), '#fafafa');
    assert.match(html, /<link rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/);

    for (const [iconPath, size] of [
      ['/apple-touch-icon.png', 180],
      ['/icon-192.png', 192],
      ['/icon-512.png', 512],
    ] as const) {
      const response = await router.fetch(new URL(iconPath, origin));
      assert.equal(response.status, 200, iconPath);
      assert.equal(response.headers.get('content-type'), 'image/png', iconPath);
      const png = new DataView(await response.arrayBuffer());
      assert.equal(png.getUint32(16), size, `${iconPath} width`);
      assert.equal(png.getUint32(20), size, `${iconPath} height`);
    }

    const manifestResponse = await router.fetch(new URL('/manifest.webmanifest', origin));
    assert.equal(manifestResponse.status, 200);
    assert.equal(
      manifestResponse.headers.get('content-type'),
      'application/manifest+json; charset=utf-8'
    );
    const manifest = await manifestResponse.json();
    assert.equal(manifest.name, 'High for This');
    assert.equal(manifest.lang, 'en');
    assert.equal(manifest.start_url, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.icons.length, 2);

    for (const [homePath, manifestPath, locale] of [
      [routes.es.home.href(), routes.es.manifest.href(), 'es'],
      [routes.fr.home.href(), routes.fr.manifest.href(), 'fr'],
    ] as const) {
      const localizedHome = await page(homePath);
      assert.match(localizedHome.html, new RegExp(`<link rel="manifest" href="${manifestPath}"`));
      const localizedManifestResponse = await router.fetch(new URL(manifestPath, origin));
      assert.equal(localizedManifestResponse.status, 200, manifestPath);
      const localizedManifest = await localizedManifestResponse.json();
      assert.equal(localizedManifest.lang, locale, manifestPath);
      assert.equal(localizedManifest.start_url, homePath, manifestPath);
      assert.equal(localizedManifest.id, homePath, manifestPath);
      assert.equal(localizedManifest.scope, '/', manifestPath);
    }
  });

  it('serves /llms.txt in Markdown, and falls back cleanly when GraphQL is down', async (t) => {
    stubGraphQL(t, {
      App,
      LlmsSummary: {
        posts,
        shows,
      },
    });
    const { status, html: md, headers } = await page(routes.llms.href());
    assert.equal(status, 200);
    assert.equal(headers.get('content-type'), 'text/markdown; charset=utf-8');
    assert.equal(headers.get('cache-control'), 'public, max-age=3600');
    assert.match(md, /^# High for This\n\n> Music as it happens\./);
    assert.match(
      md,
      /## Sections[\s\S]*- \[Recommended Shows\]\(https:\/\/highforthis\.com\/shows\)/
    );
    assert.match(md, /## Languages[\s\S]*- \[Español\]\(https:\/\/highforthis\.com\/es\)/);
    assert.match(
      md,
      /## Upcoming Shows[\s\S]*- \[Wilco at Bowery Ballroom\]\(https:\/\/highforthis\.com\/artist\/wilco\): 2030-06-14/
    );
    assert.match(
      md,
      /- \[Fourth of July Jam at Bowery Ballroom\]\(https:\/\/highforthis\.com\/shows\/s3\): 2030-07-04/
    );
    assert.match(
      md,
      /## Recent Posts[\s\S]*- \[Best of 2024\]\(https:\/\/highforthis\.com\/post\/best-of-2024\): The year in records/
    );
    assert.match(
      md,
      /## Feeds[\s\S]*- \[Podcast RSS Feed\]\(https:\/\/highforthis\.com\/podcast\.xml\)/
    );

    stubGraphQL(t, {});
    const down = await page(routes.llms.href());
    assert.equal(down.status, 200);
    assert.equal(down.headers.get('cache-control'), 'no-store');
    assert.match(down.html, /^# High for This\n/);
    assert.match(down.html, /\[Recommended Shows\]\(http:\/\/localhost\/shows\)/);
  });

  it('sends a path with a slash at its end to the path without, for good', async (t) => {
    stubGraphQL(t, { App, Shows: { shows } });
    const moved = {
      '/shows/': '/shows',
      '/shows/?utm_source=newsletter': '/shows?utm_source=newsletter',
      '/artist/wilco//': '/artist/wilco',
      '/admin/': '/admin',
    };
    for (const [path, location] of Object.entries(moved)) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 301, path);
      assert.equal(response.headers.get('location'), location, path);
    }
    // The home page's path is the slash, and a post isn't sent again as a GET
    assert.equal((await page(routes.shows.index.href())).status, 200);
    assert.notEqual((await page(routes.home.href())).status, 301);
    const posted = await router.fetch(new Request(new URL('/shows/', origin), { method: 'POST' }));
    assert.notEqual(posted.status, 301);
    assert.equal(posted.headers.get('location'), null);
    // Two slashes would start another site's address, so that path is only a page that isn't there
    const elsewhere = await router.fetch(new URL(`${origin}//example.com/`));
    assert.equal(elsewhere.status, 404);
    assert.equal(elsewhere.headers.get('location'), null);
  });

  it('says what not to crawl and where the sitemap is, with or without GraphQL', async (t) => {
    stubGraphQL(t, { App });
    const { status, html: text, headers } = await page(routes.robots.href());
    assert.equal(status, 200);
    assert.equal(headers.get('content-type'), 'text/plain; charset=utf-8');
    assert.equal(headers.get('cache-control'), 'public, max-age=3600');
    assert.equal(
      text,
      [
        'User-agent: *',
        'Disallow: /admin',
        'Disallow: /graphql',
        '',
        'Sitemap: https://highforthis.com/sitemap.xml',
        '',
      ].join('\n')
    );

    // A crawler that can't read this file stops crawling, so it's answered all the same
    stubGraphQL(t, {});
    const down = await page(routes.robots.href());
    assert.equal(down.status, 200);
    assert.match(down.html, /^Sitemap: http:\/\/localhost\/sitemap\.xml$/m);
    // With the request's address for the site's, which is a guess no one should keep
    assert.equal(down.headers.get('cache-control'), 'no-store');
  });

  it('lists every page in the sitemap, with when each last changed where that is known', async (t) => {
    const low = { id: 'a3', name: 'Low', slug: 'low' };
    const garden = { id: 'v2', name: 'Madison Square Garden', slug: 'msg' };
    const listed = (id: string, updatedAt: number) => ({
      cursor: `cursor-${id}`,
      node: { id, updatedAt, slug: `video-${id}` },
    });
    const operations = stubGraphQL(t, {
      App,
      SitemapPosts: {
        posts: {
          edges: [
            {
              cursor: 'cursor-p1',
              node: { id: 'p1', slug: post.slug, updatedAt: post.updatedAt },
            },
          ],
          pageInfo: { hasNextPage: false },
        },
      },
      // More videos than GraphQL answers at once
      SitemapVideos: ({ after }: { after?: string }) => ({
        videos: after
          ? {
              years: [2024, 2019],
              edges: [listed('2', Date.UTC(2026, 11, 2, 1))],
              pageInfo: { hasNextPage: false },
            }
          : {
              years: [2024, 2019],
              edges: [listed('1', Date.UTC(2024, 10, 22, 2))],
              pageInfo: { hasNextPage: true },
            },
      }),
      SitemapShows: { shows: { ...shows, edges: shows.edges.slice(0, 2) } },
      SitemapPodcasts: ({ after }: { after?: string }) => ({
        podcasts: after
          ? {
              edges: [{ cursor: 'cursor-e2', node: { id: 'e2' } }],
              pageInfo: { hasNextPage: false },
            }
          : {
              edges: [{ cursor: 'cursor-e1', node: { id: 'e1' } }],
              pageInfo: { hasNextPage: true },
            },
      }),
      // One of one artist is on the artist's page, and one of two has a page of its own. The last
      // is coming up too, and is listed once.
      SitemapAttended: {
        shows: {
          edges: [
            show('past-1', { localDate: '2029-01-01' }, [wilco]),
            show('past-2', { localDate: '2029-01-02' }, [wilco, spoon]),
            show('s2', { localDate: '2030-07-04' }, [wilco, spoon]),
          ],
          pageInfo: { hasNextPage: false },
        },
      },
      SitemapSeen: {
        // Wilco has a show coming up and shows we've been to, and is listed once
        artists: [{ entity: wilco }, { entity: low }],
        venues: [{ entity: garden }],
        attended: { years: [2029, 2030] },
      },
    });
    const { status, html: xml, headers } = await page(routes.sitemap.href());
    assert.equal(status, 200);
    assert.equal(headers.get('content-type'), 'application/xml');
    assert.equal(headers.get('cache-control'), 'public, max-age=3600');
    assert.match(
      xml,
      /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n<url>/
    );
    const site = 'https://highforthis.com';
    const paths = Array.from(xml.matchAll(/<loc>([^<]*)<\/loc>/g), ([, address]) => {
      assert.ok(address.startsWith(`${site}/`), address);
      return address.slice(site.length);
    });
    // Each page, and after it the same page in each other language
    const english = paths.filter((_, index) => index % LOCALES.length === 0);
    TRANSLATED_LOCALES.forEach((locale, at) => {
      assert.deepEqual(
        paths.filter((_, index) => index % LOCALES.length === at + 1),
        english.map((path) => inLocale(path, locale)),
        locale
      );
    });
    assert.deepEqual(english, [
      '/',
      '/shows',
      '/shows/calendar',
      '/shows/map',
      '/shows/history',
      '/shows/history/2030',
      '/shows/history/2029',
      '/shows/stats/artist',
      '/shows/stats/venue',
      '/places',
      '/places/eats',
      '/places/drinks',
      '/videos',
      '/videos/2024',
      '/videos/2019',
      '/posts',
      '/podcast',
      '/post/best-of-2024',
      '/podcast/e1',
      '/podcast/e2',
      '/shows/s1',
      '/shows/s2',
      '/shows/past-2',
      '/artist/low',
      '/artist/spoon',
      '/artist/wilco',
      '/venue/bowery-ballroom',
      '/venue/msg',
      '/video/video-1',
      '/video/video-2',
    ]);
    assert.ok(
      xml.includes(`<url><loc>${site}/post/best-of-2024</loc><lastmod>2024-12-28</lastmod></url>`)
    );
    assert.ok(xml.includes(`<url><loc>${site}/podcast/e1</loc></url>`));
    assert.ok(xml.includes(`<loc>${site}/video/video-2</loc><lastmod>2026-12-02</lastmod>`));
    assert.ok(xml.includes(`<url><loc>${site}/shows/s1</loc></url>`));
    assert.deepEqual(
      operations.filter((op) => op.operationName === 'SitemapVideos').map((op) => op.variables),
      [{ first: 1000 }, { after: 'cursor-1', first: 1000 }]
    );
    assert.deepEqual(
      operations.filter((op) => op.operationName === 'SitemapPodcasts').map((op) => op.variables),
      [{ first: 1000 }, { after: 'cursor-e1', first: 1000 }]
    );
    // A line for each page, and nothing between them that isn't one
    assert.equal(xml.split('\n').filter((line) => line.startsWith('<url>')).length, paths.length);
    assert.ok(xml.endsWith('</urlset>\n'));
  });

  it('keeps a sitemap using the request host out of caches', async (t) => {
    const empty = { edges: [], pageInfo: { hasNextPage: false } };
    const entries = {
      SitemapPosts: { posts: empty },
      SitemapVideos: { videos: empty },
      SitemapShows: { shows: empty },
      SitemapAttended: { shows: empty },
      SitemapPodcasts: { podcasts: empty },
      SitemapSeen: { artists: [], venues: [], attended: { years: [] } },
    };
    // The settings query can fail, or succeed with the site URL unset.
    for (const settings of [undefined, { siteSettings: { siteUrl: null } }]) {
      stubGraphQL(t, { ...entries, App: settings });
      const { status, html, headers } = await page(routes.sitemap.href());
      assert.equal(status, 200);
      assert.ok(html.includes(`<loc>${origin}/shows</loc>`));
      assert.equal(headers.get('cache-control'), 'no-store');
    }
  });

  // Part of the site listed as all of it would be worse than no list: a crawler asks again
  it("doesn't answer with a sitemap when GraphQL has no answer", async (t) => {
    stubGraphQL(t, { App });
    const { status, html, headers } = await page(routes.sitemap.href());
    assert.equal(status, 500);
    assert.doesNotMatch(html, /<urlset/);
    assert.notEqual(headers.get('cache-control'), 'public, max-age=3600');
  });
});

// The same pages under /es, in Spanish. What we wrote ourselves, such as a post, stays in English.
/** The addresses a page gives for itself in each language. */
const languages = (html: string) =>
  Object.fromEntries(
    Array.from(
      html.matchAll(/<link rel="alternate" hreflang="([^"]*)" href="([^"]*)"/g),
      ([, language, href]) => [language, href]
    )
  );

/** Every page of the site that a page links to. */
const internalLinks = (html: string) => [
  ...new Set(Array.from(html.matchAll(/<a [^>]*href="(\/[^"]*)"/g), ([, href]) => href)),
];

/** The links on a page that leave its language, which are the ones to it in the others */
const linksOut = (html: string, locale: Locale) =>
  internalLinks(html).filter((href) => href !== `/${locale}` && !href.startsWith(`/${locale}/`));

/** The header's list of languages: each one's own name, and the page in it unless this is it. */
const languageMenu = (html: string) =>
  Array.from(
    (/<ul id="languages" popover="auto"[^>]*>(.*?)<\/ul>/s.exec(html)?.[1] ?? '').matchAll(
      /<li><(?:a href="([^"]*)"|span) lang="([^"]*)"[^>]*>([^<]*)/g
    ),
    ([, href, lang, name]) => ({ lang, name, href })
  );

const menuFor = (current: Locale, path: string, search = '') =>
  LOCALES.map((lang) => ({
    lang,
    name: LANGUAGE_NAMES[lang],
    href: lang === current ? undefined : inLocale(path, lang) + search,
  }));

/** A page's address in each language, as a page in any of them gives it */
const inEachLanguage = (path: string) => ({
  ...Object.fromEntries(
    LOCALES.map((locale) => [locale, `https://highforthis.com${inLocale(path, locale)}`])
  ),
  'x-default': `https://highforthis.com${path}`,
});

describe('the pages in Spanish', () => {
  it('has the home page at /es, with its words, dates and links in Spanish', async (t) => {
    stubGraphQL(t, { App, Home: { videos, posts, shows } });
    const { status, html } = await page(routes.es.home.href());
    assert.equal(status, 200);
    assert.match(html, /<html lang="es"/);
    assert.match(html, /<title>Music as it happens\. » High for This<\/title>/);
    assert.match(meta(html, 'description') ?? '', /^Música en vivo en Nueva York: los conciertos/);

    // Its own address, and the page's in each language for a search engine to choose from
    assert.equal(canonical(html), 'https://highforthis.com/es');
    assert.deepEqual(languages(html), inEachLanguage('/'));
    assert.equal(languages(html).es, 'https://highforthis.com/es');
    assert.equal(structured(html).WebSite.inLanguage, 'es');

    assert.match(link(html, '/es/podcast') ?? '', /Podcast/);
    assert.match(link(html, '/es/shows') ?? '', /Conciertos/);
    assert.match(
      textOf(html),
      /Conciertos recomendados .*Junio de 2030 14 Vie .*Wilco .*Julio de 2030 04 Jue .*Últimos artículos/
    );
    // Every link stays in Spanish, but the ones to this page in the other languages
    assert.match(html, /<a href="\/" lang="en" hreflang="en"[^>]*>English<\/a>/);
    assert.deepEqual(
      linksOut(html, 'es'),
      LOCALES.filter((locale) => locale !== 'es').map((locale) => inLocale('/', locale))
    );
    assert.ok(link(html, '/es/artist/wilco') !== undefined);
    assert.ok(link(html, '/es/shows/s3') !== undefined);
    assert.ok(link(html, '/es/post/best-of-2024') !== undefined);
    // Untranslated English post titles on a Spanish page declare lang="en"
    assert.match(html, /<h3 [^>]*lang="en"[^>]*>Best of 2024<\/h3>/);
  });

  it('offers a page in English each other language, and keeps English as it was', async (t) => {
    stubGraphQL(t, { App, Posts: { posts } });
    const { html } = await page(routes.posts.href());
    assert.match(html, /<html lang="en-US"/);
    // The header's globe opens a list of the languages, each under its own name and a link to
    // the page in it, but the page's own. The list is a new one on each page, so it doesn't stay
    // open across a navigation.
    assert.match(html, /<button type="button" popovertarget="languages" aria-label="Language"/);
    assert.match(html, /<ul id="languages" popover="auto" data-rmx-key="\/posts"/);
    assert.match(html, /<button type="button" popovertarget="mobile-menu" aria-label="Menu"/);
    assert.match(
      html,
      /<nav id="mobile-menu" popover="auto" aria-label="Main" data-rmx-key="\/posts"/
    );
    assert.deepEqual(languageMenu(html), menuFor('en', '/posts'));
    assert.match(html, /<span lang="en" aria-current="true"[^>]*>English</);
    assert.deepEqual(languages(html), inEachLanguage('/posts'));
    assert.equal(languages(html).es, 'https://highforthis.com/es/posts');
    // The only links into another language are the ones to this page
    assert.deepEqual(
      internalLinks(html).filter((href) =>
        TRANSLATED_LOCALES.some((l) => href.startsWith(`/${l}`))
      ),
      TRANSLATED_LOCALES.map((locale) => inLocale('/posts', locale))
    );
  });

  it("says when a show is as Spanish does, on the venue's 12-hour clock", async (t) => {
    const { node } = shows.edges[2];
    stubGraphQL(t, { App, Show: { show: { ...node, artists: [{ ...spoon, appleMusic: null }] } } });
    const { status, html } = await page(routes.es.shows.show.href({ id: 's3' }));
    assert.equal(status, 200);
    assert.match(
      html,
      /<title>Fourth of July Jam en Bowery Ballroom, 4 de julio de 2030 » High for This<\/title>/
    );
    // A time in Spanish ends with the period of its "p.m.", which is the sentence's too
    assert.equal(
      meta(html, 'description'),
      'Fourth of July Jam en Bowery Ballroom, el 4 de julio de 2030, 7:30 p.m.'
    );
    assert.match(
      textOf(html),
      /Jue, 4 de julio de 2030 · 7:30 p\.m\. Fourth of July Jam Spoon → Bowery Ballroom Sitio web del evento/
    );
    assert.match(link(html, '/es/artist/spoon') ?? '', /Spoon →/);
    assert.match(link(html, '/es/venue/bowery-ballroom') ?? '', /Bowery Ballroom/);
    // The nav marks the shows' section, whose paths it knows without their language
    assert.match(html, /<a href="\/es\/shows"[^>]*aria-current="page"[^>]*>Conciertos<\/a>/);
    assert.doesNotMatch(html, /<a href="\/es"[^>]*aria-current="page"/);

    // What the page is about is the show's page in Spanish
    const { MusicEvent } = structured(html);
    assert.equal(MusicEvent.url, 'https://highforthis.com/es/shows/s3');
    assert.equal(MusicEvent.location.url, 'https://highforthis.com/es/venue/bowery-ballroom');
    assert.deepEqual(trailOf(html), [
      ['Conciertos', 'https://highforthis.com/es/shows'],
      ['Fourth of July Jam en Bowery Ballroom', 'https://highforthis.com/es/shows/s3'],
    ]);
  });

  it("goes on through the history in Spanish, in a frame's rows as on the page", async (t) => {
    // Newest first, as GraphQL answers it
    const attended = { edges: shows.edges.toReversed(), pageInfo: { hasNextPage: true } };
    stubGraphQL(t, {
      App,
      ShowsHistory: { shows: { ...attended, count: 120, years: [2030] } },
      ShowsHistoryPage: { shows: attended },
    });
    const { html } = await page(routes.es.shows.history.href());
    assert.deepEqual(titles(html), ['Historial de conciertos']);
    // Pluralized with {count} inside the string, and the day before the month
    assert.match(
      textOf(html),
      /120 conciertos a los que hemos asistido Historial de conciertos .*2030 .*04\/07 .*Fourth of July Jam .*14\/06 .*Wilco/
    );
    assert.match(link(html, '/es/shows/history?after=cursor-s1') ?? '', /Más conciertos/);
    const frame = '/es/shows/history/page?after=cursor-s1&previous=2030';
    assert.ok(html.includes(`"${frame}"`));

    const rows = await page(frame);
    assert.equal(rows.status, 200);
    assert.match(textOf(`<body>${rows.html}`), /04\/07 .*Fourth of July Jam .*14\/06 .*Wilco/);
    assert.ok(link(rows.html, '/es/venue/bowery-ballroom') !== undefined);
    assert.ok(rows.html.includes('/es/shows/history/page?after=cursor-s1'));
    assert.deepEqual(
      internalLinks(rows.html).filter((href) => !href.startsWith('/es/')),
      []
    );

    // Switching languages on a paginated page keeps the cursor in the menu links
    const paged = await page('/es/shows/history?after=cursor-s1');
    assert.deepEqual(languageMenu(paged.html), menuFor('es', '/shows/history', '?after=cursor-s1'));
  });

  it("answers in Spanish for a page that isn't there, and sends on in Spanish", async (t) => {
    stubGraphQL(t, { App });
    const { status, html } = await page('/es/no/such/page');
    assert.equal(status, 404);
    assert.match(html, /<html lang="es"/);
    assert.match(html, /<title>No encontrado » High for This<\/title>/);
    assert.deepEqual(titles(html), ['¡Uy! ¡No encontrado!']);
    assert.match(textOf(html), /Ir al inicio → Todos los conciertos →/);
    assert.deepEqual(
      linksOut(html, 'es'),
      LOCALES.filter((locale) => locale !== 'es').map((locale) => inLocale('/no/such/page', locale))
    );
    assert.deepEqual(languages(html), {});

    for (const [path, to] of Object.entries({ '/es/': '/es', '/es/shows/list': '/es/shows' })) {
      const response = await router.fetch(new URL(path, origin));
      assert.equal(response.status, 301, path);
      assert.equal(response.headers.get('location'), to, path);
    }
  });

  it('keeps what only English has out of Spanish: the admin, the feed and the files', async (t) => {
    stubGraphQL(t, { App });
    for (const path of [
      '/es/admin',
      '/es/login',
      '/es/podcast.xml',
      '/es/sitemap.xml',
      '/es/llms.txt',
    ]) {
      assert.equal((await page(path)).status, 404, path);
    }
  });
});

describe('the pages in French', () => {
  // The space French sets before a colon or an exclamation mark, which a line doesn't break at
  const noBreak = String.fromCharCode(0xa0);

  it('has the home page at /fr, with its words, dates and links in French', async (t) => {
    stubGraphQL(t, { App, Home: { videos, posts, shows } });
    const { status, html } = await page(routes.fr.home.href());
    assert.equal(status, 200);
    assert.match(html, /<html lang="fr"/);
    assert.ok(
      meta(html, 'description')?.startsWith(`La musique live à New York${noBreak}: les concerts`)
    );
    assert.equal(canonical(html), 'https://highforthis.com/fr');
    assert.deepEqual(languages(html), inEachLanguage('/'));
    assert.equal(structured(html).WebSite.inLanguage, 'fr');

    assert.match(link(html, '/fr/shows') ?? '', /Concerts/);
    // A month and a day of the week start a label with a capital, and the day keeps its period
    assert.match(
      textOf(html),
      /Concerts recommandés .*Juin 2030 14 Ven\. .*Wilco .*Juillet 2030 04 Jeu\. .*Derniers articles/
    );
    assert.match(html, /<button type="button" popovertarget="languages" aria-label="Langue"/);
    assert.deepEqual(languageMenu(html), menuFor('fr', '/'));
    assert.deepEqual(
      linksOut(html, 'fr'),
      LOCALES.filter((locale) => locale !== 'fr').map((locale) => inLocale('/', locale))
    );
    assert.ok(link(html, '/fr/artist/wilco') !== undefined);
    assert.ok(link(html, '/fr/shows/s3') !== undefined);
  });

  it('says when a show is on the 24-hour clock, as French reads a time', async (t) => {
    const { node } = shows.edges[2];
    stubGraphQL(t, { App, Show: { show: { ...node, artists: [{ ...spoon, appleMusic: null }] } } });
    const { status, html } = await page(routes.fr.shows.show.href({ id: 's3' }));
    assert.equal(status, 200);
    assert.match(
      html,
      /<title>Fourth of July Jam à Bowery Ballroom, 4 juillet 2030 » High for This<\/title>/
    );
    assert.equal(
      meta(html, 'description'),
      'Fourth of July Jam à Bowery Ballroom, le 4 juillet 2030 à 19:30.'
    );
    assert.match(
      textOf(html),
      /Jeu\. 4 juillet 2030 · 19:30 Fourth of July Jam Spoon → Bowery Ballroom Site web de l’événement/
    );
    assert.match(html, /<a href="\/fr\/shows"[^>]*aria-current="page"[^>]*>Concerts<\/a>/);
    assert.equal(structured(html).MusicEvent.url, 'https://highforthis.com/fr/shows/s3');
  });

  it("answers in French for a page that isn't there", async (t) => {
    stubGraphQL(t, { App });
    const missing = await page('/fr/no/such/page');
    assert.equal(missing.status, 404);
    assert.match(missing.html, /<title>Introuvable » High for This<\/title>/);
    assert.deepEqual(titles(missing.html), ['Aïe ! Introuvable !']);
    assert.ok(missing.html.includes(`Aïe${noBreak}! Introuvable${noBreak}!`));
    assert.match(textOf(missing.html), /Retour à l’accueil → Tous les concerts →/);
  });
});

describe('the pages in Portuguese', () => {
  it('has the home page at /pt, with its words, dates and links in Portuguese', async (t) => {
    stubGraphQL(t, { App, Home: { videos, posts, shows } });
    const { status, html } = await page(routes.pt.home.href());
    assert.equal(status, 200);
    assert.match(html, /<html lang="pt"/);
    assert.ok(meta(html, 'description')?.startsWith('Música ao vivo em Nova York: os shows'));
    assert.equal(canonical(html), 'https://highforthis.com/pt');
    assert.deepEqual(languages(html), inEachLanguage('/'));
    assert.match(
      textOf(html),
      /Shows recomendados .*Junho de 2030 14 Sex\. .*Wilco .*Julho de 2030 04 Qui\. .*Últimos posts/
    );
    assert.deepEqual(languageMenu(html), menuFor('pt', '/'));
    assert.ok(link(html, '/pt/artist/wilco') !== undefined);
  });

  it('says when a show is on the 24-hour clock, as Brazilian Portuguese reads a time', async (t) => {
    const { node } = shows.edges[2];
    stubGraphQL(t, { App, Show: { show: { ...node, artists: [{ ...spoon, appleMusic: null }] } } });
    const { status, html } = await page(routes.pt.shows.show.href({ id: 's3' }));
    assert.equal(status, 200);
    assert.equal(
      meta(html, 'description'),
      'Fourth of July Jam em Bowery Ballroom, em 4 de julho de 2030, às 19:30.'
    );
    assert.match(textOf(html), /Qui\., 4 de julho de 2030 · 19:30 .*Site do evento/);
  });
});

describe('sitemap crawl and hreflang reciprocity', () => {
  it('serves every sitemap URL in every language with 200, valid internal links, and reciprocal hreflang clusters', async (t) => {
    const site = 'https://highforthis.com';
    const emptyPage = { edges: [], pageInfo: { hasNextPage: false } };
    const singleShowPage = { edges: [shows.edges[0]], pageInfo: { hasNextPage: false } };
    const singleVideoPage = {
      years: [2024],
      count: 1,
      edges: [{ cursor: 'cursor-1', node: { ...video('1'), updatedAt: Date.UTC(2024, 10, 22) } }],
      pageInfo: { hasNextPage: false, hasPreviousPage: false },
    };

    stubGraphQL(t, {
      App,
      SitemapPosts: {
        posts: {
          edges: [
            { cursor: 'cursor-p1', node: { id: 'p1', slug: post.slug, updatedAt: post.updatedAt } },
          ],
          pageInfo: { hasNextPage: false },
        },
      },
      SitemapVideos: { videos: singleVideoPage },
      SitemapShows: { shows: singleShowPage },
      SitemapAttended: { shows: singleShowPage },
      ShowsMap: { shows: singleShowPage },
      Places: { establishments: { edges: [], pageInfo: {} } },
      SitemapPodcasts: {
        podcasts: {
          edges: [{ cursor: 'cursor-e1', node: { id: 'e1' } }],
          pageInfo: { hasNextPage: false },
        },
      },
      SitemapSeen: {
        artists: [{ entity: wilco }],
        venues: [{ entity: bowery }],
        attended: { years: [2024] },
      },
      Home: { videos: singleVideoPage, posts: { edges: [{ node: post }] }, shows: singleShowPage },
      Shows: { shows: singleShowPage },
      ShowsHistory: {
        shows: { ...singleShowPage, count: 1, years: [2024] },
      },
      ShowStats: {
        leaders: [
          { count: 1, firstLocalDate: '2024-06-14', lastLocalDate: '2024-06-14', entity: wilco },
        ],
        showStats: [{ count: 1, entity: wilco }],
        showTotals: { artists: 1, firstLocalDate: '2024-06-14', shows: 1, venues: 1 },
      },
      Videos: { videos: singleVideoPage },
      Video: { video: video('1') },
      Posts: { posts: { edges: [{ node: post }], pageInfo: { hasNextPage: false } } },
      Post: { post },
      Podcasts: { podcasts: { edges: [{ node: episode }] } },
      Podcast: { podcast: episode },
      Show: { show: shows.edges[0].node },
      Artist: {
        artist: { ...wilco, website: null, appleMusic: null },
        shows: emptyPage,
        attended: emptyPage,
      },
      Venue: { venue: bowery, shows: emptyPage, attended: emptyPage },
    });

    const sitemap = await page(routes.sitemap.href());
    assert.equal(sitemap.status, 200);
    const urls = Array.from(sitemap.html.matchAll(/<loc>([^<]+)<\/loc>/g), ([, loc]) => loc);
    assert.ok(
      urls.length >= 16 * LOCALES.length,
      `expected full localized sitemap, got ${urls.length}`
    );

    const crawledPaths = new Set<string>();

    for (const fullUrl of urls) {
      assert.ok(fullUrl.startsWith(site), fullUrl);
      const pathname = fullUrl.slice(site.length) || '/';
      crawledPaths.add(pathname);

      // Zero redirect chains and zero 4xx/5xx across every sitemap URL
      const response = await router.fetch(new URL(pathname, origin));
      assert.equal(response.status, 200, pathname);
      const html = await response.text();
      assert.equal(canonical(html), fullUrl, `${pathname} canonical`);
      assert.equal(meta(html, 'robots'), undefined, `${pathname} should be indexable`);

      // Every page names the same page in each language, all of which the sitemap has
      const cluster = languages(html);
      assert.deepEqual(cluster, inEachLanguage(withoutLocale(pathname)), pathname);
      assert.ok(
        Object.values(cluster).every((url) => urls.includes(url)),
        `${pathname} names a page that isn't in the sitemap`
      );

      // Every internal link on every crawled page must avoid trailing-slash redirects and resolve cleanly
      for (const href of internalLinks(html)) {
        const target = new URL(href, origin);
        if (target.pathname !== '/') {
          assert.equal(
            target.pathname.endsWith('/'),
            false,
            `${pathname} links to trailing-slash URL ${href}`
          );
        }
        if (!crawledPaths.has(target.pathname)) {
          const check = await router.fetch(target);
          assert.equal(check.status, 200, `broken link ${href} on ${pathname}`);
          await check.arrayBuffer();
        }
      }
    }
  });
});
