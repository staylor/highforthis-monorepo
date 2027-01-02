import { and, eq, inList } from 'remix/data-table';

import db from '#/database/db.ts';
import { searchSite } from '#/database/full-text.ts';
import {
  artists,
  establishments,
  podcasts,
  posts,
  shows,
  venues,
  videos,
} from '#/database/tables.ts';
import type { Resolvers } from '#types/graphql.ts';

import { type EstablishmentSource, withTerms } from './Establishment.ts';
import { includeVenuesAndArtists, type ShowSource } from './Show.ts';
import { type Connection, parseConnection } from './utils/collection.ts';

/**
 * A page of what was found, as a connection. The search has every match's ID in order, so only the
 * page's records are loaded, and put back in that order. Check visibility again when loading them
 * so a post made a draft since the search can't give away the new revision.
 */
async function found<TNode extends { id: string }>(
  ids: string[],
  args: { first?: number | null; after?: string | null },
  load: (ids: string[]) => Promise<TNode[]>
): Promise<Connection<TNode>> {
  let remaining = ids;
  const page = async (skip: number, take: number) => {
    const wanted = ids.slice(skip, skip + take);
    if (wanted.length === 0) return [];
    const nodes = new Map((await load(wanted)).map((node) => [node.id, node]));
    if (nodes.size < wanted.length) {
      const missing = new Set(wanted.filter((id) => !nodes.has(id)));
      remaining = ids.filter((id) => !missing.has(id));
    }
    return wanted.flatMap((id) => nodes.get(id) ?? []);
  };
  const connection = await parseConnection(
    { count: async () => ids.length },
    { offset: (skip) => ({ limit: (take) => ({ all: () => page(skip, take) }) }) },
    args
  );
  // If a record disappeared, refill its slot and count and number the page without it.
  return remaining === ids ? connection : found(remaining, args, load);
}

const resolvers = {
  SearchResults: {
    artists: ({ ids }, args) =>
      found(ids.artist, args, (page) =>
        db.findMany(artists, { where: and(inList('id', page), eq('excludeFromSearch', false)) })
      ),
    venues: ({ ids }, args) =>
      found(ids.venue, args, (page) =>
        db.findMany(venues, { where: and(inList('id', page), eq('excludeFromSearch', false)) })
      ),
    establishments: ({ ids }, args) =>
      found<EstablishmentSource>(ids.establishment, args, (page) =>
        db.findMany(establishments, { where: inList('id', page), ...withTerms })
      ),
    async shows({ ids }, args) {
      const connection = await found<ShowSource>(ids.show, args, (page) =>
        db.findMany(shows, { where: inList('id', page) })
      );
      await includeVenuesAndArtists(connection.edges.map(({ node }) => node));
      // The filter `years` lists the years of
      return { ...connection, filter: ids.show.length ? inList('id', ids.show) : null };
    },
    videos: ({ ids }, args) =>
      found(ids.video, args, (page) => db.findMany(videos, { where: inList('id', page) })),
    posts: ({ ids }, args) =>
      found(ids.post, args, (page) =>
        db.findMany(posts, { where: and(inList('id', page), eq('status', 'PUBLISH')) })
      ),
    podcasts: ({ ids }, args) =>
      found(ids.podcast, args, (page) => db.findMany(podcasts, { where: inList('id', page) })),
  },
  Query: {
    search: (_, { query, includeVideos }) => searchSite(query, includeVideos),
  },
} satisfies Resolvers;

export default resolvers;
