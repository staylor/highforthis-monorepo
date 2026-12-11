const Artist = `#graphql      
  type Artist {
    id: String!
    name: String!
    slug: String!
    description: String
    appleMusic: AppleMusicData
    featuredMedia: [MediaUpload!]
    website: String
    excludeFromSearch: Boolean
  }

  type ArtistEdge {
    node: Artist!
    cursor: String!
  }

  type ArtistConnection {
    count: Int!
    edges: [ArtistEdge!]!
    pageInfo: PageInfo!
  }

  # The slug is made from the name
  input CreateArtistInput {
    name: String!
    description: String
    featuredMedia: [String]
    website: String
    excludeFromSearch: Boolean
  }

  input UpdateArtistInput {
    name: String
    slug: String
    description: String
    featuredMedia: [String]
    website: String
    appleMusic: AppleMusicDataInput
    excludeFromSearch: Boolean
  }

  extend type Query {
    artists(
      first: Int
      after: String
      last: Int
      before: String
      search: String
      filtered: Boolean
    ): ArtistConnection
    artist(id: String, slug: String): Artist
  }

  extend type Mutation {
    createArtist(input: CreateArtistInput!): Artist
    updateArtist(id: String!, input: UpdateArtistInput!): Artist
    # [String] while a live web still declares it so; removeRows skips a null
    removeArtist(ids: [String]!): Boolean
  }
`;

export default Artist;
