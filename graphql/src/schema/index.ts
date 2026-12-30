import AppleMusic from '#/schema/AppleMusic.ts';
import Artist from '#/schema/Artist.ts';
import EditorState from '#/schema/EditorState.ts';
import Establishment from '#/schema/Establishment.ts';
import Listing from '#/schema/Listing.ts';
import MapPreview from '#/schema/MapPreview.ts';
import Media from '#/schema/Media.ts';
import Podcast from '#/schema/Podcast.ts';
import Post from '#/schema/Post.ts';
import Search from '#/schema/Search.ts';
import Settings from '#/schema/Settings.ts';
import Show from '#/schema/Show.ts';
import ShowStats from '#/schema/ShowStats.ts';
import User from '#/schema/User.ts';
import Venue from '#/schema/Venue.ts';
import Video from '#/schema/Video.ts';

const modules = [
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

const typeDefs = `#graphql
  type Query

  type Mutation

  type PageInfo {
    endCursor: String
    hasPreviousPage: Boolean
    hasNextPage: Boolean
  }

  ${modules.map((node) => node.replace('#graphql', '')).join('\n\n')}
`;

export default typeDefs;
