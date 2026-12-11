import { GraphQLError, type GraphQLResolveInfo } from 'graphql';
import type { Middleware } from 'remix/router';

import type { AppContext, UserWithRoles } from '#/context.ts';
import { Admin, AuthUser } from '#/http.ts';

export function isAdmin(user?: UserWithRoles | null): user is UserWithRoles {
  return Boolean(user?.roles.some((role) => role.name === 'admin'));
}

/** Any field's resolver, as far as requireAdmin can tell */
export type AnyResolver = (
  parent: never,
  args: never,
  context: AppContext,
  info: GraphQLResolveInfo
) => unknown;

/** The resolver, for admins only: anyone else gets an error */
export function requireAdmin<TResolver extends AnyResolver>(resolver: TResolver): TResolver {
  const guarded: AnyResolver = (parent, args, context, info) => {
    if (!isAdmin(context.authUser)) {
      throw new GraphQLError('Admin access required', {
        extensions: { code: context.authUser ? 'FORBIDDEN' : 'UNAUTHENTICATED' },
      });
    }
    return resolver(parent, args, context, info);
  };
  // It takes what the resolver takes, and answers what it answers
  return guarded as TResolver;
}

/**
 * Answers 401 unless `jwt()` found an admin, and puts the admin on `context.admin`. Every admin
 * route goes through this, after `jwt()`.
 */
export function adminOnly(): Middleware<{
  key: typeof Admin;
  value: UserWithRoles;
  property: 'admin';
}> {
  return (context, next) => {
    const user = context.get(AuthUser);
    if (!isAdmin(user)) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    context.set(Admin, user, { property: 'admin' });
    return next();
  };
}
