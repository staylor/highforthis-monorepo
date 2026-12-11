import { cop } from 'remix/middleware/cop';
import { createRedirectResponse } from 'remix/response/redirect';
import { createContextKey, type Action, type Controller, type Middleware } from 'remix/router';
import type { Route, RouteMap } from 'remix/routes';

import { adminToken, expiredAdminCookie } from '#/lib/admin/session.ts';
import { createGraphQLClient, graphqlFetch, type GraphQLClient } from '#/lib/graphql.ts';
import { logger } from '#/lib/logger.ts';
import type { AppContext } from '#/router.ts';
import { routes } from '#/routes.ts';

// Admin routes are made with `adminController()` and `adminAction()`, below, so none can leave out
// either middleware: a controller's middleware doesn't reach the route maps nested in its own.

interface AdminSession {
  token: string;
  gql: GraphQLClient;
}

export const Admin = createContextKey<AdminSession>();

const loginRedirect = (init?: ResponseInit) =>
  createRedirectResponse(routes.login.index.href({ error: 'unauthorized' }), init);

const unavailable = () => new Response('Unable to validate the admin session', { status: 503 });

/**
 * Lets the request through only with an admin session GraphQL accepts, and puts it on
 * `context.admin`. Signed-out people go to the login page, a session GraphQL rejects is
 * removed, and it answers 503 when GraphQL can't say.
 */
export function requireAdmin(): Middleware<{
  key: typeof Admin;
  value: AdminSession;
  property: 'admin';
}> {
  return async (context, next) => {
    const token = await adminToken(context.request.headers.get('cookie'));
    if (!token) {
      return loginRedirect();
    }

    let response: Response;
    try {
      response = await graphqlFetch('/auth/session', {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (error) {
      // GraphQL is down or too slow to answer, which says nothing about the session, so it stays
      logger.error({ err: error }, 'Could not check the admin session');
      return unavailable();
    }
    await response.body?.cancel();
    if (response.status === 401 || response.status === 403) {
      return loginRedirect({ headers: { 'Set-Cookie': await expiredAdminCookie() } });
    }
    if (!response.ok) {
      return unavailable();
    }

    context.set(Admin, { token, gql: createGraphQLClient(token) }, { property: 'admin' });
    return next();
  };
}

const crossOriginProtection = cop({
  onDeny: () => new Response('Bad Request', { status: 400 }),
});

/**
 * Rejects posts from anywhere but this site with a 400. Browsers say where a request came from in
 * `Sec-Fetch-Site`, which pages can't set: anything but `same-origin` (or `none`, typed into the
 * address bar) is turned away, other subdomains of this site included. Without it, an `Origin`
 * that doesn't match this request's host is. A request with neither didn't come from a browser,
 * so it can't carry an admin's cookie, and passes. On Railway the request URL has the public
 * host, because the server trusts the edge's forwarded headers.
 */
export function sameOrigin(): Middleware {
  return crossOriginProtection;
}

// `sameOrigin()` first, so a forged post is turned away before GraphQL is asked about its cookie.
// It checks only posts and other unsafe methods, so a page that only shows things takes it too.
const adminMiddleware = [sameOrigin(), requireAdmin()] as const;
type AdminMiddleware = typeof adminMiddleware;

/**
 * A controller for a section of the admin, behind `sameOrigin()` and `requireAdmin()`. Like remix's
 * `createController()`, it takes the route map only for its types.
 */
export function adminController<routeMap extends RouteMap>(
  _routeMap: routeMap,
  actions: Controller<routeMap, AppContext, AdminMiddleware>['actions']
): Controller<routeMap, AppContext, AdminMiddleware> {
  return { middleware: adminMiddleware, actions };
}

/** One admin route's handler, behind `sameOrigin()` and `requireAdmin()`, like `createAction()` */
export function adminAction<route extends Route>(
  _route: route,
  handler: Exclude<
    Action<route, AppContext, AdminMiddleware>,
    (...args: never[]) => unknown
  >['handler']
): Action<route, AppContext, AdminMiddleware> {
  return { middleware: adminMiddleware, handler };
}
