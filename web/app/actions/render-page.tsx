import { gql } from 'graphql-tag';
import { css, type RemixNode } from 'remix/component';
import type { Middleware } from 'remix/router';

import { adminToken } from '#/lib/admin/session.ts';
import { inLocale, LOCALES } from '#/lib/locales.ts';
import { siteImage, type SharedImage } from '#/lib/shared-images.ts';
import type { Thing } from '#/lib/structured-data.ts';
import { summarize } from '#/lib/summary.ts';
import type { AppContext } from '#/router.ts';
import type { AppQuery, SiteSettings } from '#/types/graphql.ts';
import { ErrorScreen } from '#/ui/error-screen.tsx';
import { Link } from '#/ui/link.tsx';
import { pinkButton, quietButton } from '#/ui/public/styles.ts';

import { Document, type ImagePreload, type PageMeta } from './document.tsx';
import { warmOptimizedImage } from './image.ts';

const SITE_TITLE = 'High for This';
const SITE_TAGLINE = 'Music as it happens.';

export function titleTemplate(
  title: string | undefined | null,
  siteSettings?: Pick<SiteSettings, 'siteTitle' | 'tagline'>
) {
  return `${title || siteSettings?.tagline || SITE_TAGLINE} » ${siteSettings?.siteTitle || SITE_TITLE}`;
}

// What every page shows: the site's name and footer, and the podcast's feed and details. What
// one page shows, such as the home page's upcoming shows, is in that page's own query.
const appQuery = gql`
  query App {
    podcastSettings {
      description
      feedLink
      title
      image {
        destination
        fileName
      }
    }
    siteSettings {
      copyrightText
      language
      siteTitle
      siteUrl
      tagline
    }
  }
`;

/**
 * What the App query answered, or nothing when it failed. Every page renders without it, as the
 * error page has to while GraphQL is down.
 */
export type RootData = Partial<AppQuery>;

// One App query per request, shared by the prefetch middleware and the page. Keyed by the
// request rather than stored on the context, so any controller's context can use it, whatever
// its middleware has added.
const rootData = new WeakMap<Request, Promise<RootData>>();

/** Page actions share one memoized App query per request. */
export function loadRootData(context: Pick<AppContext, 'gql' | 'request'>): Promise<RootData> {
  let data = rootData.get(context.request);
  if (!data) {
    // The client has logged why it failed
    data = context.gql.query<AppQuery>(appQuery).catch(() => ({}));
    rootData.set(context.request, data);
  }
  return data;
}

/**
 * Where the site is, for links to its own pages: its setting, or failing that the request's.
 * Without a slash at its end, so a path follows it.
 */
export function siteUrl(
  context: Pick<AppContext, 'url'>,
  { siteSettings }: { siteSettings?: { siteUrl?: string | null } | null }
) {
  return (siteSettings?.siteUrl || context.url.origin).replace(/\/+$/, '');
}

/** What the site is called: its setting, or failing that its name as the pages say it. */
export function siteName(context: Pick<AppContext, 't'>, { siteSettings }: RootData) {
  return siteSettings?.siteTitle || context.t('title');
}

/** Controller middleware that starts the App query before the action runs its own. */
export function prefetchRootData(): Middleware {
  return (context, next) => {
    void loadRootData(context as unknown as AppContext);
    return next();
  };
}

interface PageOptions {
  title?: string | null;
  /**
   * What the page holds, in a sentence or two: what a search result says under its title, and a
   * shared link under its picture.
   */
  description?: string | null;
  /** A picture to share the page with. A page without one has the site's own. */
  image?: SharedImage | null;
  /** What Open Graph calls the page, when it's more than a page of a website: an article, say. */
  type?: string;
  /**
   * Keeps the page out of search results, while its links are still followed: a later page of a
   * list, or a year with nothing in it.
   */
  noindex?: boolean;
  /** What the page is about, in schema.org's terms. */
  data?: Thing[];
  /** Its pictures above the fold: preloaded, once the server has started on the ones it makes. */
  preloads?: (ImagePreload | undefined)[];
  layout?: 'app' | 'bare';
  status?: number;
}

/**
 * What a search engine and a shared link make of a page that's there. The page's address is the
 * site's with the page's path and nothing after it, so a link with a campaign's parameters on it
 * is the same page. A page kept out of search results has no address to be kept under, in any
 * language.
 */
function pageMeta(context: AppContext, root: RootData, options: PageOptions): PageMeta {
  const site = siteUrl(context, root);
  const name = siteName(context, root);
  // Spelled as the site's own links are: st%2E-vincent is st.-vincent
  const pathname = context.url.pathname
    .split('/')
    .map((part) => encodeURIComponent(decodeURIComponent(part)))
    .join('/');
  return {
    title: options.title || name,
    description: summarize(options.description),
    url: options.noindex ? undefined : `${site}${pathname}`,
    languages: options.noindex
      ? undefined
      : LOCALES.map((locale) => ({ locale, url: `${site}${inLocale(pathname, locale)}` })),
    image: options.image ?? siteImage(site, name),
    type: options.type ?? 'website',
    noindex: options.noindex,
    data: options.data,
  };
}

/**
 * Links prefetch their page on hover or press, but Remix discards the HTML and the click fetches
 * it again, so every click rendered the page twice. Caching it briefly lets the click reuse the
 * prefetch. A signed-in admin's pages aren't cached, so they show edits right away, and with
 * Vary: Cookie, pages cached before signing in or out aren't reused after.
 */
const reusable = { 'Cache-Control': 'private, max-age=30', Vary: 'Cookie' };

export async function renderPage(context: AppContext, page: RemixNode, options: PageOptions = {}) {
  const preloads =
    options.preloads?.flatMap((image) => (image?.src || image?.srcset ? [image] : [])) ?? [];
  for (const { src } of preloads) warmOptimizedImage(src);
  const root = await loadRootData(context);
  const { t, locale, pages } = context;
  const app = {
    t,
    locale,
    pages,
    root,
    pathname: context.url.pathname,
    search: context.url.search,
  };
  const signedIn = (await adminToken(context.request)) !== null;
  const status = options.status ?? 200;
  return context.render(
    <Document
      app={app}
      title={titleTemplate(options.title, root.siteSettings)}
      // A page that isn't there, or that failed, is nothing to find or to share
      meta={status === 200 ? pageMeta(context, root, options) : undefined}
      preloads={preloads}
      layout={options.layout}
      nonce={context.nonce}
    >
      {page}
    </Document>,
    { status, headers: status === 200 && !signedIn ? reusable : { 'Cache-Control': 'no-store' } }
  );
}

const primary = css(pinkButton);
const secondary = css(quietButton);

/**
 * The 404 page, for a path no route matches and for a post, show or the like that isn't there. It
 * keeps the site's header and footer, so there's somewhere to go from it.
 */
export function renderNotFound(context: AppContext) {
  const { t, pages } = context;
  return renderPage(
    context,
    <ErrorScreen status={404} message={t('notFound.message')}>
      <Link href={pages.home.href()} mix={primary}>
        {t('error.home')} →
      </Link>
      <Link href={pages.shows.index.href()} mix={secondary}>
        {t('shows.all')} →
      </Link>
    </ErrorScreen>,
    { title: t('notFound.title'), status: 404 }
  );
}

/** The 500 page, in the bare frame: what to say, and links to try the page again or leave it. */
export function renderError(context: AppContext) {
  const { t, pages } = context;
  return renderPage(
    context,
    <ErrorScreen status={500} message={t('error.message')}>
      <a href={context.url.pathname + context.url.search} mix={primary}>
        {t('error.retry')}
      </a>
      <Link href={pages.home.href()} mix={secondary}>
        {t('error.home')} →
      </Link>
    </ErrorScreen>,
    { title: t('error.title'), layout: 'bare', status: 500 }
  );
}
