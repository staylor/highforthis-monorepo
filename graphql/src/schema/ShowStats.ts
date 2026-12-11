const ShowStats = `#graphql
  enum ShowEntityType {
    ARTIST
    VENUE
  }

  union ShowEntity = Artist | Venue

  type ShowStat {
    count: Int!
    # The advertised venue days (YYYY-MM-DD) of the first and latest shows
    firstLocalDate: String!
    lastLocalDate: String!
    entity: ShowEntity!
  }

  # The shows we've been to, all told, since the first
  type ShowTotals {
    shows: Int!
    artists: Int!
    venues: Int!
    firstLocalDate: String
  }

  extend type Query {
    # The artists or venues we've seen the most, most first, and only the first so many if asked
    showStats(entity: ShowEntityType!, first: Int): [ShowStat!]!
    showTotals: ShowTotals!
  }
`;

export default ShowStats;
