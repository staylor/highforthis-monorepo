// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class SearchResults: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.SearchResults
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<SearchResults>>

  public struct MockFields: Sendable {
    @Field<ArtistConnection>("artists") public var artists
    @Field<EstablishmentConnection>("establishments") public var establishments
    @Field<Bool>("fuzzy") public var fuzzy
    @Field<PodcastConnection>("podcasts") public var podcasts
    @Field<PostConnection>("posts") public var posts
    @Field<ShowConnection>("shows") public var shows
    @Field<VenueConnection>("venues") public var venues
    @Field<VideoConnection>("videos") public var videos
  }
}

public extension Mock where O == SearchResults {
  convenience init(
    artists: Mock<ArtistConnection> = Mock<ArtistConnection>(),
    establishments: Mock<EstablishmentConnection> = Mock<EstablishmentConnection>(),
    fuzzy: Bool = false,
    podcasts: Mock<PodcastConnection> = Mock<PodcastConnection>(),
    posts: Mock<PostConnection> = Mock<PostConnection>(),
    shows: Mock<ShowConnection> = Mock<ShowConnection>(),
    venues: Mock<VenueConnection> = Mock<VenueConnection>(),
    videos: Mock<VideoConnection> = Mock<VideoConnection>()
  ) {
    self.init()
    _setEntity(artists, for: \.artists)
    _setEntity(establishments, for: \.establishments)
    _setScalar(fuzzy, for: \.fuzzy)
    _setEntity(podcasts, for: \.podcasts)
    _setEntity(posts, for: \.posts)
    _setEntity(shows, for: \.shows)
    _setEntity(venues, for: \.venues)
    _setEntity(videos, for: \.videos)
  }
}
