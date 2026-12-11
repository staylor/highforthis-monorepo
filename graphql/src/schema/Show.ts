const Show = `#graphql
  type ShowSchedule {
    """Advertised calendar day at the venue (YYYY-MM-DD)."""
    localDate: String!
    """Venue clock time, through milliseconds when supplied. Null until announced."""
    localTime: String
    """IANA zone identifier when known."""
    timeZone: String
    """Confirmed start in Unix milliseconds, when known."""
    startsAt: Float
  }

  input ShowScheduleInput {
    localDate: String!
    localTime: String
    timeZone: String
    startsAt: Float
  }

  type Show {
    id: String!
    title: String
    notes: String
    schedule: ShowSchedule!
    url: String
    attended: Boolean
    artists: [Artist!]!
    venue: Venue!
  }

  type ShowEdge {
    node: Show!
    cursor: String!
  }

  type ShowConnection {
    years: [Int!]
    count: Int
    edges: [ShowEdge!]!
    pageInfo: PageInfo!
  }

  input CreateShowInput {
    title: String
    notes: String
    schedule: ShowScheduleInput!
    url: String
    attended: Boolean
    artists: [String!]!
    venue: String!
  }

  input BulkCreateShowInput {
    artists: [String!]!
    attended: Boolean
    schedule: ShowScheduleInput!
    venue: String!
  }

  type BulkCreateShowsResult {
    artistsCreated: Int!
    showsCreated: Int!
    venuesCreated: Int!
  }

  input UpdateShowInput {
    title: String
    notes: String
    schedule: ShowScheduleInput
    url: String
    attended: Boolean
    artists: [String]
    venue: String
  }

  enum ShowOrder {
    ASC
    DESC
  }

  input EntityArg {
    id: String
    slug: String
  }

  extend type Query {
    shows(
      first: Int
      after: String
      last: Int
      before: String
      # The shows to come, soonest first. Today's stay listed until the day is over in New York.
      latest: Boolean
      attended: Boolean
      year: Int
      # With no year, only the shows in the newest one's year, the first of the connection's years
      mostRecentYear: Boolean
      artist: EntityArg
      venue: EntityArg
      search: String
      order: ShowOrder
    ): ShowConnection
    show(id: String, lastAdded: Boolean): Show
  }

  extend type Mutation {
    bulkCreateShows(input: [BulkCreateShowInput!]!): BulkCreateShowsResult!
    createShow(input: CreateShowInput!): Show
    updateShow(id: String!, input: UpdateShowInput!): Show
    # [String] while a live web still declares it so; removeRows skips a null
    removeShow(ids: [String]!): Boolean
  }
`;

export default Show;
