const Establishment = `#graphql
  type Cuisine {
    id: String!
    # A dish of it, or a plate
    emoji: String!
    name: String!
    slug: String!
  }

  type CuisineEdge {
    node: Cuisine!
    cursor: String!
  }

  type CuisineConnection {
    count: Int!
    edges: [CuisineEdge!]!
    pageInfo: PageInfo!
  }

  type Neighborhood {
    id: String!
    name: String!
    slug: String!
  }

  type NeighborhoodEdge {
    node: Neighborhood!
    cursor: String!
  }

  type NeighborhoodConnection {
    count: Int!
    edges: [NeighborhoodEdge!]!
    pageInfo: PageInfo!
  }

  enum EstablishmentType {
    BAR
    RESTAURANT
  }

  type EstablishmentCoordinates {
    latitude: Float
    longitude: Float
  }

  type Establishment {
    id: String!
    # Its cuisine's, or a bar's
    emoji: String!
    type: EstablishmentType!
    title: String!
    slug: String!
    description: String
    address: String
    streetAddress: String
    city: String
    state: String
    postalCode: String
    coordinates: EstablishmentCoordinates
    website: String
    cuisine: Cuisine
    neighborhood: Neighborhood
    updatedAt: Float!
  }

  type EstablishmentEdge {
    node: Establishment!
    cursor: String!
  }

  type EstablishmentConnection {
    count: Int!
    edges: [EstablishmentEdge!]!
    pageInfo: PageInfo!
  }

  # The slugs are made from the names and the title
  input CreateCuisineInput {
    name: String!
  }

  input UpdateCuisineInput {
    name: String
    slug: String
  }

  input CreateNeighborhoodInput {
    name: String!
  }

  input UpdateNeighborhoodInput {
    name: String
    slug: String
  }

  # A pair to save, which isn't looked up. Without both, the address is looked up instead.
  input EstablishmentCoordinatesInput {
    latitude: Float
    longitude: Float
  }

  # The cuisine and the neighborhood are IDs. The empty parts of the address are looked up.
  input CreateEstablishmentInput {
    type: EstablishmentType!
    title: String!
    description: String
    streetAddress: String
    city: String
    state: String
    postalCode: String
    coordinates: EstablishmentCoordinatesInput
    website: String
    cuisine: String
    neighborhood: String
  }

  input UpdateEstablishmentInput {
    type: EstablishmentType
    title: String
    slug: String
    description: String
    streetAddress: String
    city: String
    state: String
    postalCode: String
    coordinates: EstablishmentCoordinatesInput
    website: String
    cuisine: String
    neighborhood: String
  }

  extend type Query {
    cuisines(first: Int, after: String, search: String): CuisineConnection
    cuisine(id: String!): Cuisine
    neighborhoods(first: Int, after: String, search: String): NeighborhoodConnection
    neighborhood(id: String!): Neighborhood
    establishments(
      first: Int
      after: String
      search: String
      type: EstablishmentType
    ): EstablishmentConnection
    establishment(id: String!): Establishment
  }

  extend type Mutation {
    createCuisine(input: CreateCuisineInput!): Cuisine
    updateCuisine(id: String!, input: UpdateCuisineInput!): Cuisine
    removeCuisine(ids: [String!]!): Boolean
    createNeighborhood(input: CreateNeighborhoodInput!): Neighborhood
    updateNeighborhood(id: String!, input: UpdateNeighborhoodInput!): Neighborhood
    removeNeighborhood(ids: [String!]!): Boolean
    createEstablishment(input: CreateEstablishmentInput!): Establishment
    updateEstablishment(id: String!, input: UpdateEstablishmentInput!): Establishment
    removeEstablishment(ids: [String!]!): Boolean
  }
`;

export default Establishment;
