import { describe, expect, it, vi } from 'vitest';

import { requireAdmin } from '#/authorization.ts';
import type { AppContext, UserWithRoles } from '#/context.ts';
import resolvers from '#/resolvers/index.ts';

// Any resolver: requireAdmin turns the request away before the resolver reads its arguments
type Resolver = (parent: unknown, args: unknown, context: AppContext, info: unknown) => unknown;

function user(...roles: string[]) {
  return {
    id: 'user-1',
    roles: roles.map((name) => ({ id: `role-${name}`, name, userId: 'user-1' })),
  } as UserWithRoles;
}

function call(resolver: unknown, context: AppContext) {
  return (resolver as Resolver)({}, {}, context, {});
}

describe('requireAdmin', () => {
  it('runs the resolver for an admin', () => {
    const guarded = requireAdmin(() => 'ok');

    expect(call(guarded, { authUser: user('admin') })).toBe('ok');
  });

  it('rejects an anonymous request without running the resolver', () => {
    const resolver = vi.fn();

    expect(() => call(requireAdmin(resolver), {})).toThrow(
      expect.objectContaining({ extensions: { code: 'UNAUTHENTICATED' } })
    );
    expect(resolver).not.toHaveBeenCalled();
  });

  it('rejects a signed-in user without the admin role', () => {
    const resolver = vi.fn();

    expect(() => call(requireAdmin(resolver), { authUser: user('editor') })).toThrow(
      expect.objectContaining({ extensions: { code: 'FORBIDDEN' } })
    );
    expect(resolver).not.toHaveBeenCalled();
  });
});

describe('resolvers', () => {
  it('reject every mutation and admin-only query from an anonymous request', () => {
    const guarded: [string, unknown][] = [
      ...Object.entries(resolvers.Mutation).map(([name, resolver]): [string, unknown] => [
        `Mutation.${name}`,
        resolver,
      ]),
      ['Query.appleMusicAlbums', resolvers.Query.appleMusicAlbums],
      ['Query.cuisine', resolvers.Query.cuisine],
      ['Query.cuisines', resolvers.Query.cuisines],
      ['Query.establishment', resolvers.Query.establishment],
      ['Query.establishments', resolvers.Query.establishments],
      ['Query.media', resolvers.Query.media],
      ['Query.mediaSettings', resolvers.Query.mediaSettings],
      ['Query.neighborhood', resolvers.Query.neighborhood],
      ['Query.neighborhoods', resolvers.Query.neighborhoods],
      ['Query.uploads', resolvers.Query.uploads],
      ['Query.user', resolvers.Query.user],
      ['Query.users', resolvers.Query.users],
      ['Query.venueListings', resolvers.Query.venueListings],
      ['SiteSettings.emailAddress', resolvers.SiteSettings?.emailAddress],
      ['Show.notes', resolvers.Show?.notes],
      ['Artist.excludeFromSearch', resolvers.Artist?.excludeFromSearch],
      ['Venue.excludeFromSearch', resolvers.Venue?.excludeFromSearch],
      ['Venue.listingsUrl', resolvers.Venue?.listingsUrl],
      ['ImageUpload.originalName', resolvers.ImageUpload?.originalName],
      ['AudioUpload.originalName', resolvers.AudioUpload?.originalName],
      ['VideoUpload.originalName', resolvers.VideoUpload?.originalName],
    ];

    for (const [name, resolver] of guarded) {
      expect(() => call(resolver, {}), name).toThrow('Admin access required');
    }
  });
});
