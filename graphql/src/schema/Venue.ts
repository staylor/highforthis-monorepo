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
    featuredMedia: [MediaUpload!]
    website: String
    listingsUrl: String
    excludeFromSearch: Boolean
    permanentlyClosed: Boolean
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
      last: Int
      before: String
      search: String
      filtered: Boolean
    ): VenueConnection
    venue(id: String, slug: String): Venue
  }

  extend type Mutation {
    createVenue(input: CreateVenueInput!): Venue
    updateVenue(id: String!, input: UpdateVenueInput!): Venue
    # [String] while a live web still declares it so; removeRows skips a null
    removeVenue(ids: [String]!): Boolean
  }
`;

export default Venue;
