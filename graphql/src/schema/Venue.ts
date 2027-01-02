const Venue = `#graphql      
  type VenueCoordinates {
    latitude: Float
    longitude: Float
  }

  type Venue {
    id: String!
    name: String!
    slug: String!
    description: String
    capacity: String
    address: String
    streetAddress: String
    city: String
    state: String
    postalCode: String
    coordinates: VenueCoordinates
    # Upload directory containing light.webp and dark.webp once both previews are ready.
    mapPreviewPath: String
    featuredMedia: [MediaUpload!]
    website: String
    listingsUrl: String
    excludeFromSearch: Boolean
    permanentlyClosed: Boolean
    updatedAt: Float!
  }

  type VenueEdge {
    node: Venue!
    cursor: String!
  }

  type VenueConnection {
    count: Int!
    edges: [VenueEdge!]!
    pageInfo: PageInfo!
  }

  # The slug is made from the name
  input CreateVenueInput {
    name: String!
    description: String
    featuredMedia: [String]
    website: String
    listingsUrl: String
    streetAddress: String
    city: String
    state: String
    postalCode: String
    capacity: String
    coordinates: VenueCoordinatesInput
    excludeFromSearch: Boolean
    permanentlyClosed: Boolean
  }

  input VenueCoordinatesInput {
    latitude: Float
    longitude: Float
  }

  input UpdateVenueInput {
    name: String
    slug: String
    description: String
    featuredMedia: [String]
    website: String
    listingsUrl: String
    streetAddress: String
    city: String
    state: String
    postalCode: String
    capacity: String
    coordinates: VenueCoordinatesInput
    excludeFromSearch: Boolean
    permanentlyClosed: Boolean
  }

  extend type Query {
    venues(
      first: Int
      after: String
      search: String
      filtered: Boolean
    ): VenueConnection
    venue(id: String, slug: String): Venue
  }

  extend type Mutation {
    createVenue(input: CreateVenueInput!): Venue
    updateVenue(id: String!, input: UpdateVenueInput!): Venue
    removeVenue(ids: [String!]!): Boolean
  }
`;

export default Venue;
