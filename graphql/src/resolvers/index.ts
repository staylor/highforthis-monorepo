import { type AnyResolver, requireAdmin } from '#/authorization.ts';
import AppleMusic from '#/resolvers/AppleMusic.ts';
import Artist from '#/resolvers/Artist.ts';
import EditorState from '#/resolvers/EditorState.ts';
import Establishment from '#/resolvers/Establishment.ts';
import Listing from '#/resolvers/Listing.ts';
import MapPreview from '#/resolvers/MapPreview.ts';
import Media from '#/resolvers/Media.ts';
import Podcast from '#/resolvers/Podcast.ts';
import Post from '#/resolvers/Post.ts';
import Search from '#/resolvers/Search.ts';
import Settings from '#/resolvers/Settings.ts';
import Show from '#/resolvers/Show.ts';
import ShowStats from '#/resolvers/ShowStats.ts';
import User from '#/resolvers/User.ts';
import Venue from '#/resolvers/Venue.ts';
import Video from '#/resolvers/Video.ts';
import type { MutationResolvers, QueryResolvers, Resolvers } from '#types/graphql.ts';

const modules: Resolvers[] = [
  AppleMusic,
  Artist,
  EditorState,
  Establishment,
  Listing,
  MapPreview,
  Media,
  Podcast,
  Post,
  Search,
  Settings,
  Show,
  ShowStats,
  User,
  Venue,
  Video,
];

// Each module's types, with the fields the modules add to the same type merged into one
const merged = modules.reduce<Record<string, object>>((all, mod) => {
  for (const [type, fields] of Object.entries(mod)) {
    all[type] = { ...all[type], ...fields };
  }
  return all;
}, {}) as Resolvers;

/** The fields, with the ones `names` lists for admins only */
function forAdmins<TFields extends { [Name in keyof TFields]?: AnyResolver }>(
  fields: TFields,
  names: (keyof TFields)[]
): TFields {
  const guarded = { ...fields };
  for (const name of names) {
    const resolver = fields[name];
    if (typeof resolver !== 'function') {
      throw new Error(`Unknown admin field: ${String(name)}`);
    }
    guarded[name] = requireAdmin(resolver);
  }
  return guarded;
}

// Every mutation, and any query listed here, requires an admin. `uploads` and `media` expose the
// media library, with each file's original name, including images for posts not yet published. The site
// lists the establishments, each with its cuisine and neighborhood, and the rest is for their forms.
const adminQueries: (keyof QueryResolvers)[] = [
  'appleMusicAlbums',
  'cuisine',
  'cuisines',
  'establishment',
  'media',
  'mediaSettings',
  'neighborhood',
  'neighborhoods',
  'uploads',
  'user',
  'users',
  'venueListings',
];

const { Query = {}, Mutation = {} } = merged;

const resolvers = {
  ...merged,
  Query: forAdmins(Query, adminQueries),
  Mutation: forAdmins(Mutation, Object.keys(Mutation) as (keyof MutationResolvers)[]),
} satisfies Resolvers;

export default resolvers;
