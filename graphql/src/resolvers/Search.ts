import { inList } from 'remix/data-table';

import db from '#/database/db.ts';
import { searchSite } from '#/database/full-text.ts';
import {
  artists,
  podcastMedia,
  podcasts,
  posts,
  shows,
  venues,
  videos,
} from '#/database/tables.ts';
import type { Resolvers } from '#types/graphql.ts';

import { postIncludes } from './Post.ts';
import { includeVenuesAndArtists, type ShowSource } from './Show.ts';
import { parseConnection } from './utils/collection.ts';

/**
 * A page of what was found, as a connection. The search has every match's ID in order, so only the
 * page's records are loaded, and put back in that order. One deleted since the search is left out.
 */
function found<TNode extends { id: string }>(
  ids: string[],
  args: { first?: number | null; after?: string | null },
  load: (ids: string[]) => Promise<TNode[]>
) {
  const page = async (skip: number, take: number) => {
    const wanted = ids.slice(skip, skip + take);
    if (wanted.length === 0) return [];
    const nodes = new Map((await load(wanted)).map((node) => [node.id, node]));
    return wanted.flatMap((id) => nodes.get(id) ?? []);
  };
  return parseConnection(
    { count: async () => ids.length },
    { offset: (skip) => ({ limit: (take) => ({ all: () => page(skip, take) }) }) },
    args
  );
}

const resolvers = {
  SearchResults: {
    artists: ({ ids }, args) =>
      found(ids.artist, args, (page) => db.findMany(artists, { where: inList('id', page) })),
    venues: ({ ids }, args) =>
      found(ids.venue, args, (page) => db.findMany(venues, { where: inList('id', page) })),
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
        db.findMany(posts, { where: inList('id', page), with: postIncludes })
      ),
    podcasts: ({ ids }, args) =>
      found(ids.podcast, args, (page) =>
        db.findMany(podcasts, { where: inList('id', page), with: podcastMedia })
      ),
  },
  Query: {
    search: (_, { query }) => searchSite(query),
  },
} satisfies Resolvers;

export default resolvers;
