import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { brotliCompress } from 'node:zlib';

import { createFetchProxy } from 'remix/fetch-proxy';
import { openLazyFile } from 'remix/fs';
import { AcceptEncoding } from 'remix/headers/accept-encoding';
import { createFileResponse } from 'remix/response/file';
import { createRedirectResponse } from 'remix/response/redirect';
import { createContextKey, type Middleware, type RequestContext } from 'remix/router';

import { adminToken } from '#/lib/admin/session.ts';
import { createGraphQLClient, graphqlHost, type GraphQLClient } from '#/lib/graphql.ts';
import { getT, type SiteTFunction } from '#/lib/i18n.ts';
import { localeOf, type Locale } from '#/lib/locales.ts';
import { mapLibraryFiles } from '#/lib/maplibre-bundle.ts';
import { openObserveFile, openObserveScript } from '#/lib/openobserve-bundle.ts';
import { pagesIn, type Pages } from '#/routes.ts';

import { sameOrigin } from './admin.ts';

const vendorFiles = new Map([[openObserveScript, openObserveFile], ...mapLibraryFiles]);
const compressedFiles = new Map<string, File>();
let compressing: Promise<void> | undefined;

/**
 * Compresses the vendor files with Brotli's best quality. It takes seconds, and the CDN keeps the
 * copy it's first sent for a year, so the server starts it on boot and waits on it if a Brotli
 * request arrives before it finishes.
 */
export function compressVendorFiles() {
  compressing ??= Promise.all(
    [...vendorFiles.values()].map(async (path) => {
      const { name, type, lastModified } = openLazyFile(path);
      const bytes = await promisify(brotliCompress)(await readFile(path));
      compressedFiles.set(path, new File([bytes], name, { type, lastModified }));
    })
  )
    .then(() => undefined)
    .catch((error: unknown) => {
      compressing = undefined;
      throw error;
    });
  return compressing;
}

/** Serves the OpenObserve SDK's bundle and MapLibre, and only those files, from their packages. */
export function vendorBundles(): Middleware {
  return async (context, next) => {
    const path = vendorFiles.get(context.url.pathname);
    const { method, headers } = context.request;
    if (!path || (method !== 'GET' && method !== 'HEAD')) {
      return next();
    }
    const encoding = headers.get('accept-encoding');
    const prefersBrotli =
      encoding !== null &&
      AcceptEncoding.from(encoding).getPreferred(['br', 'gzip', 'deflate']) === 'br';
    if (prefersBrotli && compressing && !compressedFiles.has(path)) {
      await compressing.catch(() => {});
    }
    const compressed = prefersBrotli ? compressedFiles.get(path) : undefined;
    const response = await createFileResponse(compressed ?? openLazyFile(path), context.request, {
      cacheControl: 'public, max-age=31536000, immutable',
    });
    if (compressed) {
      response.headers.set('Vary', 'Accept-Encoding');
      if (response.ok) {
        response.headers.set('Content-Encoding', 'br');
      }
    }
    return response;
  };
}

// Looked up per request rather than captured at startup, so tests can stub fetch.
const fetchNow: typeof fetch = (input, init) => globalThis.fetch(input, init);
const graphqlProxy = createFetchProxy(graphqlHost, { fetch: fetchNow });

const onlyPost = () =>
  new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
const checkOrigin = sameOrigin();

function forwardWithoutCookies(request: Request) {
  if (!request.headers.has('cookie')) {
    return graphqlProxy(request);
  }
  const headers = new Headers(request.headers);
  headers.delete('cookie');
  return graphqlProxy(
    new Request(request, { headers, duplex: request.body ? 'half' : undefined } as RequestInit)
  );
}

/**
 * The media upload page posts files from the browser, which can't read the httpOnly session
 * cookie, so the admin's token goes with them for GraphQL to check that the uploader is an admin.
 * Turning the cookie into a token is what a forged post from another site would want, so only
 * this site's own posts get it.
 */
function forwardUpload(context: RequestContext) {
  const { request } = context;
  if (request.method !== 'POST') {
    return onlyPost();
  }
  return checkOrigin(context, async () => {
    const token = await adminToken(request);
    if (!token) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    const headers = new Headers(request.headers);
    headers.delete('cookie');
    headers.set('Authorization', `Bearer ${token}`);
    // A streamed body needs duplex: 'half' to be passed on
    return graphqlProxy(new Request(request, { headers, duplex: 'half' } as RequestInit));
  });
}

/**
 * Signing in with a passkey asks GraphQL for its options from the browser, so this stays on this
 * domain, which is the passkeys' origin. Starting saves nothing, so it isn't limited: the sign-in
 * form's posts are.
 */
function forwardPasskeyStart({ request }: RequestContext) {
  return request.method === 'POST' ? forwardWithoutCookies(request) : onlyPost();
}

// The only GraphQL paths the browser needs on this domain
const exact: Record<string, (context: RequestContext) => Response | Promise<Response>> = {
  '/upload': forwardUpload,
  '/auth/passkeys/authenticate/options': forwardPasskeyStart,
  '/graphql': ({ request }) => forwardWithoutCookies(request),
};

export function proxies(): Middleware {
  return (context, next) => {
    const forward = exact[context.url.pathname];
    return forward ? forward(context) : next();
  };
}

/**
 * A path with a slash at its end is the path without it, for good: /shows/ is /shows. A page has
 * one address that way, where a link with a slash on its end found no page at all.
 */
export function withoutTrailingSlash(): Middleware {
  return (context, next) => {
    const { pathname, search } = context.url;
    const { method } = context.request;
    if ((method !== 'GET' && method !== 'HEAD') || !pathname.endsWith('/')) {
      return next();
    }
    const path = pathname.replace(/\/+$/, '');
    // The home page's path is the slash itself. Two slashes would start another site's address,
    // which this never sends anyone to.
    if (!path.startsWith('/') || path.startsWith('//')) {
      return next();
    }
    return createRedirectResponse(`${path}${search}`, 301);
  };
}

export const GraphQL = createContextKey<GraphQLClient>();
export const Translate = createContextKey<SiteTFunction>();
export const Language = createContextKey<Locale>();
export const LanguagePages = createContextKey<Pages>();

/**
 * The language of the request's path as `context.locale`, with its translation function as
 * `context.t` and its pages, for links that stay in it, as `context.pages`. A path under no
 * language's code is in English: the admin's, and a page that isn't there.
 */
export function translations(): Middleware<
  [
    { key: typeof Language; value: Locale; property: 'locale' },
    { key: typeof Translate; value: SiteTFunction; property: 't' },
    { key: typeof LanguagePages; value: Pages; property: 'pages' },
  ]
> {
  return (context, next) => {
    const locale = localeOf(context.url.pathname);
    context.set(Language, locale, { property: 'locale' });
    context.set(Translate, getT(locale), { property: 't' });
    context.set(LanguagePages, pagesIn(locale), { property: 'pages' });
    return next();
  };
}

/** A GraphQL client for the request, as `context.gql`. */
export function graphql(): Middleware<{
  key: typeof GraphQL;
  value: GraphQLClient;
  property: 'gql';
}> {
  return (context, next) => {
    context.set(GraphQL, createGraphQLClient(), { property: 'gql' });
    return next();
  };
}
