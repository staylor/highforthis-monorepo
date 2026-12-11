// @generated
// This file was automatically generated and should not be edited.

@_exported import ApolloAPI
@_spi(Execution) @_spi(Unsafe) import ApolloAPI

nonisolated public struct ShowQuery: GraphQLQuery {
  public static let operationName: String = "Show"
  public static let operationDocument: ApolloAPI.OperationDocument = .init(
    definition: .init(
      #"query Show($id: String!) { show(id: $id) { __typename id title url artists { __typename id name slug appleMusic { __typename id artwork { __typename ...Artwork_artwork } } } schedule { __typename localDate localTime } venue { __typename id name slug } } }"#,
      fragments: [Artwork_artwork.self]
    ))

  public var id: String

  public init(id: String) {
    self.id = id
  }

  @_spi(Unsafe) public var __variables: Variables? { ["id": id] }

  nonisolated public struct Data: HighForThisAPI.SelectionSet {
    @_spi(Unsafe) public let __data: DataDict
    @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

    @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Query }
    @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
      .field("show", Show?.self, arguments: ["id": .variable("id")]),
    ] }
    @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
      ShowQuery.Data.self
    ] }

    public var show: Show? { __data["show"] }

    /// Show
    ///
    /// Parent Type: `Show`
    nonisolated public struct Show: HighForThisAPI.SelectionSet {
      @_spi(Unsafe) public let __data: DataDict
      @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

      @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Show }
      @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
        .field("__typename", String.self),
        .field("id", String.self),
        .field("title", String?.self),
        .field("url", String?.self),
        .field("artists", [Artist].self),
        .field("schedule", Schedule.self),
        .field("venue", Venue.self),
      ] }
      @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
        ShowQuery.Data.Show.self
      ] }

      public var id: String { __data["id"] }
      public var title: String? { __data["title"] }
      public var url: String? { __data["url"] }
      public var artists: [Artist] { __data["artists"] }
      public var schedule: Schedule { __data["schedule"] }
      public var venue: Venue { __data["venue"] }

      /// Show.Artist
      ///
      /// Parent Type: `Artist`
      nonisolated public struct Artist: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Artist }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("id", String.self),
          .field("name", String.self),
          .field("slug", String.self),
          .field("appleMusic", AppleMusic?.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          ShowQuery.Data.Show.Artist.self
        ] }

        public var id: String { __data["id"] }
        public var name: String { __data["name"] }
        public var slug: String { __data["slug"] }
        public var appleMusic: AppleMusic? { __data["appleMusic"] }

        /// Show.Artist.AppleMusic
        ///
        /// Parent Type: `AppleMusicData`
        nonisolated public struct AppleMusic: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.AppleMusicData }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("id", String?.self),
            .field("artwork", Artwork?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            ShowQuery.Data.Show.Artist.AppleMusic.self
          ] }

          public var id: String? { __data["id"] }
          public var artwork: Artwork? { __data["artwork"] }

          /// Show.Artist.AppleMusic.Artwork
          ///
          /// Parent Type: `AppleMusicArtwork`
          nonisolated public struct Artwork: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.AppleMusicArtwork }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .fragment(Artwork_artwork.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              ShowQuery.Data.Show.Artist.AppleMusic.Artwork.self,
              Artwork_artwork.self
            ] }

            public var height: Int? { __data["height"] }
            public var url: String? { __data["url"] }
            public var width: Int? { __data["width"] }

            public struct Fragments: FragmentContainer {
              @_spi(Unsafe) public let __data: DataDict
              @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

              public var artwork_artwork: Artwork_artwork { _toFragment() }
            }
          }
        }
      }

      /// Show.Schedule
      ///
      /// Parent Type: `ShowSchedule`
      nonisolated public struct Schedule: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ShowSchedule }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("localDate", String.self),
          .field("localTime", String?.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          ShowQuery.Data.Show.Schedule.self
        ] }

        /// Advertised calendar day at the venue (YYYY-MM-DD).
        public var localDate: String { __data["localDate"] }
        /// Venue clock time, through milliseconds when supplied. Null until announced.
        public var localTime: String? { __data["localTime"] }
      }

      /// Show.Venue
      ///
      /// Parent Type: `Venue`
      nonisolated public struct Venue: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Venue }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("id", String.self),
          .field("name", String.self),
          .field("slug", String.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          ShowQuery.Data.Show.Venue.self
        ] }

        public var id: String { __data["id"] }
        public var name: String { __data["name"] }
        public var slug: String { __data["slug"] }
      }
    }
  }
}
