const Video = `#graphql      
  type Video {
    id: String!
    dataId: String!
    slug: String!
    dataType: String!
    dataPlaylistId: String!
    year: Int!
    publishedAt: Float!
    publishedISO: String!
    title: String!
    thumbnails: [VideoThumbnail!]!
    """Width over height: 0.5625 for a video shot upright. Null until YouTube has said."""
    aspectRatio: Float
    """The uploads bucket's folder of its poster in WebP, by width. Null until it's saved."""
    posterPath: String
    updatedAt: Float!
  }

  type VideoThumbnail {
    url: String!
    width: Int!
    height: Int!
  }

  type VideoEdge {
    node: Video!
    cursor: String!
  }

  type VideoConnection {
    years: [Int!]
    count: Int!
    edges: [VideoEdge!]!
    pageInfo: PageInfo!
  }

  """What an import from YouTube did"""
  type VideoImport {
    added: Int!
    removed: Int!
    """
    Whether it finished: every playlist was read, and the server wasn't stopping. Nothing is removed
    unless every playlist was read.
    """
    complete: Boolean!
  }

  input CreateVideoInput {
    dataId: String
    slug: String!
    dataType: String
    dataPlaylistId: String
    year: Int!
    publishedAt: Float!
    publishedISO: String
    title: String!
    position: Int
  }

  input UpdateVideoInput {
    dataId: String
    slug: String
    dataType: String
    dataPlaylistId: String
    year: Int
    publishedAt: Float
    publishedISO: String
    title: String
    position: Int
  }

  extend type Query {
    videos(
      first: Int
      after: String
      last: Int
      before: String
      year: Int
      search: String
    ): VideoConnection
    video(id: String, slug: String): Video
  }

  extend type Mutation {
    createVideo(input: CreateVideoInput!): Video
    updateVideo(id: String!, input: UpdateVideoInput!): Video
    removeVideo(ids: [String!]!): Boolean
    """Imports the videos from YouTube now, as the schedule does every four hours"""
    importVideos: VideoImport!
  }
`;

export default Video;
