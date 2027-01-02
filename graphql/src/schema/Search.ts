const Search = `#graphql
  """What a search of the site found: each kind of record apart, the best match first."""
  type SearchResults {
    """
    Whether nothing had every word that was typed, and these are only spelled like it.
    """
    fuzzy: Boolean!
    artists(first: Int, after: String): ArtistConnection!
    venues(first: Int, after: String): VenueConnection!
    establishments(first: Int, after: String): EstablishmentConnection!
    shows(first: Int, after: String): ShowConnection!
    videos(first: Int, after: String): VideoConnection!
    posts(first: Int, after: String): PostConnection!
    podcasts(first: Int, after: String): PodcastConnection!
  }

  extend type Query {
    # Drafts and what's marked to exclude from search aren't found, whoever asks
    search(
      query: String!
      """Whether videos can match or influence the closest spelling. TVs can't play them."""
      includeVideos: Boolean! = true
    ): SearchResults!
  }
`;

export default Search;
