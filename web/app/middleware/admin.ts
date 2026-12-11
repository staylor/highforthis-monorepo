import { cop } from 'remix/middleware/cop';
import { createRedirectResponse } from 'remix/response/redirect';
import { createContextKey, type Action, type Controller, type Middleware } from 'remix/router';
import type { Route, RouteMap } from 'remix/routes';

import { adminToken, expiredAdminCookie } from '#/lib/adminSession.ts';
import { createGraphQLClient, graphqlFetch, type GraphQLClient } from '#/lib/graphql.ts';
import { logger } from '#/lib/logger.ts';
import type { AppContext } from '#/router.ts';

// Use `adminController()` / `adminAction()` on every admin route so `sameOrigin()` and
// `requireAdmin()` are always enforced in that order (controller middleware doesn't apply to
// nested route maps).

interface AdminSession {
  token: string;
  gql: GraphQLClient;
}

export const Admin = createContextKey<AdminSession>();

const loginRedirect = (init?: ResponseInit) => createRedirectResponse('/login/unauthorized', init);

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

const adminMiddleware = [sameOrigin(), requireAdmin()] as const;

type AdminActionHandler<R extends Route> = Exclude<
  Action<R, AppContext, typeof adminMiddleware>,
  (...args: never[]) => unknown
>['handler'];

/**
 * Defines a form/list admin controller with `sameOrigin()` and `requireAdmin()` always enforced,
 * so a new admin route cannot accidentally omit CSRF protection or session authentication.
 */
export function adminController<Routes extends RouteMap>(
  routeMap: Routes,
  actions: Controller<Routes, AppContext, typeof adminMiddleware>['actions']
): Controller<Routes, AppContext, typeof adminMiddleware> {
  void routeMap;
  return { middleware: adminMiddleware, actions };
}

/** Defines a single admin route action with `sameOrigin()` and `requireAdmin()` enforced. */
export function adminAction<R extends Route>(
  route: R,
  handler: AdminActionHandler<R>
): Action<R, AppContext, typeof adminMiddleware> {
  void route;
  return { middleware: adminMiddleware, handler };
}
