// @generated
// This file was automatically generated and should not be edited.

@_exported import ApolloAPI
@_spi(Execution) @_spi(Unsafe) import ApolloAPI

nonisolated public struct ArtistQuery: GraphQLQuery {
  public static let operationName: String = "Artist"
  public static let operationDocument: ApolloAPI.OperationDocument = .init(
    definition: .init(
      #"query Artist($slug: String!) { artist(slug: $slug) { __typename id name website appleMusic { __typename id url artwork { __typename ...Artwork_artwork } } } attended: shows(artist: { slug: $slug }, attended: true, first: 100) { __typename ...DatedShowsSection_shows count } shows(artist: { slug: $slug }, first: 100, latest: true) { __typename ...DatedShowsSection_shows } }"#,
      fragments: [Artwork_artwork.self, DatedShowsSection_shows.self, ShowList_show.self]
    ))

  public var slug: String

  public init(slug: String) {
    self.slug = slug
  }

  @_spi(Unsafe) public var __variables: Variables? { ["slug": slug] }

  nonisolated public struct Data: HighForThisAPI.SelectionSet {
    @_spi(Unsafe) public let __data: DataDict
    @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

    @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Query }
    @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
      .field("artist", Artist?.self, arguments: ["slug": .variable("slug")]),
      .field("shows", alias: "attended", Attended?.self, arguments: [
        "artist": ["slug": .variable("slug")],
        "attended": true,
        "first": 100
      ]),
      .field("shows", Shows?.self, arguments: [
        "artist": ["slug": .variable("slug")],
        "first": 100,
        "latest": true
      ]),
    ] }
    @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
      ArtistQuery.Data.self
    ] }

    public var artist: Artist? { __data["artist"] }
    public var attended: Attended? { __data["attended"] }
    public var shows: Shows? { __data["shows"] }

    /// Artist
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
        .field("website", String?.self),
        .field("appleMusic", AppleMusic?.self),
      ] }
      @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
        ArtistQuery.Data.Artist.self
      ] }

      public var id: String { __data["id"] }
      public var name: String { __data["name"] }
      public var website: String? { __data["website"] }
      public var appleMusic: AppleMusic? { __data["appleMusic"] }

      /// Artist.AppleMusic
      ///
      /// Parent Type: `AppleMusicData`
      nonisolated public struct AppleMusic: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.AppleMusicData }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("id", String?.self),
          .field("url", String?.self),
          .field("artwork", Artwork?.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          ArtistQuery.Data.Artist.AppleMusic.self
        ] }

        public var id: String? { __data["id"] }
        public var url: String? { __data["url"] }
        public var artwork: Artwork? { __data["artwork"] }

        /// Artist.AppleMusic.Artwork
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
            ArtistQuery.Data.Artist.AppleMusic.Artwork.self,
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

    /// Attended
    ///
    /// Parent Type: `ShowConnection`
    nonisolated public struct Attended: HighForThisAPI.SelectionSet {
      @_spi(Unsafe) public let __data: DataDict
      @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

      @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ShowConnection }
      @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
        .field("__typename", String.self),
        .field("count", Int?.self),
        .fragment(DatedShowsSection_shows.self),
      ] }
      @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
        ArtistQuery.Data.Attended.self,
        DatedShowsSection_shows.self
      ] }

      public var count: Int? { __data["count"] }
      public var edges: [Edge] { __data["edges"] }
      public var pageInfo: PageInfo { __data["pageInfo"] }

      public struct Fragments: FragmentContainer {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        public var datedShowsSection_shows: DatedShowsSection_shows { _toFragment() }
      }

      public typealias Edge = DatedShowsSection_shows.Edge

      public typealias PageInfo = DatedShowsSection_shows.PageInfo
    }

    /// Shows
    ///
    /// Parent Type: `ShowConnection`
    nonisolated public struct Shows: HighForThisAPI.SelectionSet {
      @_spi(Unsafe) public let __data: DataDict
      @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

      @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ShowConnection }
      @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
        .field("__typename", String.self),
        .fragment(DatedShowsSection_shows.self),
      ] }
      @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
        ArtistQuery.Data.Shows.self,
        DatedShowsSection_shows.self
      ] }

      public var edges: [Edge] { __data["edges"] }
      public var pageInfo: PageInfo { __data["pageInfo"] }

      public struct Fragments: FragmentContainer {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        public var datedShowsSection_shows: DatedShowsSection_shows { _toFragment() }
      }

      public typealias Edge = DatedShowsSection_shows.Edge

      public typealias PageInfo = DatedShowsSection_shows.PageInfo
    }
  }
}
