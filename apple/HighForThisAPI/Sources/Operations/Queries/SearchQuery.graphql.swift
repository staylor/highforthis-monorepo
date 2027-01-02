// @generated
// This file was automatically generated and should not be edited.

@_exported import ApolloAPI
@_spi(Execution) @_spi(Unsafe) import ApolloAPI

nonisolated public struct SearchQuery: GraphQLQuery {
  public static let operationName: String = "Search"
  public static let operationDocument: ApolloAPI.OperationDocument = .init(
    definition: .init(
      #"query Search($after: String, $artists: Int!, $establishments: Int!, $includeVideos: Boolean!, $podcasts: Int!, $posts: Int!, $query: String!, $shows: Int!, $venues: Int!, $videos: Int!) { search(includeVideos: $includeVideos, query: $query) { __typename fuzzy artists(after: $after, first: $artists) { __typename count edges { __typename node { __typename id name slug appleMusic { __typename artwork { __typename ...Artwork_artwork } } } } pageInfo { __typename endCursor hasNextPage } } establishments(after: $after, first: $establishments) { __typename count edges { __typename node { __typename ...Place_establishment } } pageInfo { __typename endCursor hasNextPage } } podcasts(after: $after, first: $podcasts) { __typename count edges { __typename node { __typename id date description title audio { __typename id duration } } } pageInfo { __typename endCursor hasNextPage } } posts(after: $after, first: $posts) { __typename count edges { __typename node { __typename id date slug summary title } } pageInfo { __typename endCursor hasNextPage } } shows(after: $after, first: $shows) { __typename count edges { __typename node { __typename ...ShowList_show } } pageInfo { __typename endCursor hasNextPage } } venues(after: $after, first: $venues) { __typename count edges { __typename node { __typename id city name slug state } } pageInfo { __typename endCursor hasNextPage } } videos(after: $after, first: $videos) { __typename count edges { __typename node { __typename ...Video_video } } pageInfo { __typename endCursor hasNextPage } } } }"#,
      fragments: [Artwork_artwork.self, Place_establishment.self, ShowList_show.self, Video_video.self]
    ))

  public var after: GraphQLNullable<String>
  public var artists: Int32
  public var establishments: Int32
  public var includeVideos: Bool
  public var podcasts: Int32
  public var posts: Int32
  public var query: String
  public var shows: Int32
  public var venues: Int32
  public var videos: Int32

  public init(
    after: GraphQLNullable<String>,
    artists: Int32,
    establishments: Int32,
    includeVideos: Bool,
    podcasts: Int32,
    posts: Int32,
    query: String,
    shows: Int32,
    venues: Int32,
    videos: Int32
  ) {
    self.after = after
    self.artists = artists
    self.establishments = establishments
    self.includeVideos = includeVideos
    self.podcasts = podcasts
    self.posts = posts
    self.query = query
    self.shows = shows
    self.venues = venues
    self.videos = videos
  }

  @_spi(Unsafe) public var __variables: Variables? { [
    "after": after,
    "artists": artists,
    "establishments": establishments,
    "includeVideos": includeVideos,
    "podcasts": podcasts,
    "posts": posts,
    "query": query,
    "shows": shows,
    "venues": venues,
    "videos": videos
  ] }

  nonisolated public struct Data: HighForThisAPI.SelectionSet {
    @_spi(Unsafe) public let __data: DataDict
    @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

    @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Query }
    @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
      .field("search", Search.self, arguments: [
        "includeVideos": .variable("includeVideos"),
        "query": .variable("query")
      ]),
    ] }
    @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
      SearchQuery.Data.self
    ] }

    public var search: Search { __data["search"] }

    /// Search
    ///
    /// Parent Type: `SearchResults`
    nonisolated public struct Search: HighForThisAPI.SelectionSet {
      @_spi(Unsafe) public let __data: DataDict
      @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

      @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.SearchResults }
      @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
        .field("__typename", String.self),
        .field("fuzzy", Bool.self),
        .field("artists", Artists.self, arguments: [
          "after": .variable("after"),
          "first": .variable("artists")
        ]),
        .field("establishments", Establishments.self, arguments: [
          "after": .variable("after"),
          "first": .variable("establishments")
        ]),
        .field("podcasts", Podcasts.self, arguments: [
          "after": .variable("after"),
          "first": .variable("podcasts")
        ]),
        .field("posts", Posts.self, arguments: [
          "after": .variable("after"),
          "first": .variable("posts")
        ]),
        .field("shows", Shows.self, arguments: [
          "after": .variable("after"),
          "first": .variable("shows")
        ]),
        .field("venues", Venues.self, arguments: [
          "after": .variable("after"),
          "first": .variable("venues")
        ]),
        .field("videos", Videos.self, arguments: [
          "after": .variable("after"),
          "first": .variable("videos")
        ]),
      ] }
      @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
        SearchQuery.Data.Search.self
      ] }

      /// Whether nothing had every word that was typed, and these are only spelled like it.
      public var fuzzy: Bool { __data["fuzzy"] }
      public var artists: Artists { __data["artists"] }
      public var establishments: Establishments { __data["establishments"] }
      public var podcasts: Podcasts { __data["podcasts"] }
      public var posts: Posts { __data["posts"] }
      public var shows: Shows { __data["shows"] }
      public var venues: Venues { __data["venues"] }
      public var videos: Videos { __data["videos"] }

      /// Search.Artists
      ///
      /// Parent Type: `ArtistConnection`
      nonisolated public struct Artists: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ArtistConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Artists.self
        ] }

        public var count: Int { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Artists.Edge
        ///
        /// Parent Type: `ArtistEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ArtistEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Artists.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Artists.Edge.Node
          ///
          /// Parent Type: `Artist`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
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
              SearchQuery.Data.Search.Artists.Edge.Node.self
            ] }

            public var id: String { __data["id"] }
            public var name: String { __data["name"] }
            public var slug: String { __data["slug"] }
            public var appleMusic: AppleMusic? { __data["appleMusic"] }

            /// Search.Artists.Edge.Node.AppleMusic
            ///
            /// Parent Type: `AppleMusicData`
            nonisolated public struct AppleMusic: HighForThisAPI.SelectionSet {
              @_spi(Unsafe) public let __data: DataDict
              @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

              @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.AppleMusicData }
              @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
                .field("__typename", String.self),
                .field("artwork", Artwork?.self),
              ] }
              @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
                SearchQuery.Data.Search.Artists.Edge.Node.AppleMusic.self
              ] }

              public var artwork: Artwork? { __data["artwork"] }

              /// Search.Artists.Edge.Node.AppleMusic.Artwork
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
                  SearchQuery.Data.Search.Artists.Edge.Node.AppleMusic.Artwork.self,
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
        }

        /// Search.Artists.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Artists.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }

      /// Search.Establishments
      ///
      /// Parent Type: `EstablishmentConnection`
      nonisolated public struct Establishments: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.EstablishmentConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Establishments.self
        ] }

        public var count: Int { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Establishments.Edge
        ///
        /// Parent Type: `EstablishmentEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.EstablishmentEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Establishments.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Establishments.Edge.Node
          ///
          /// Parent Type: `Establishment`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Establishment }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .fragment(Place_establishment.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              SearchQuery.Data.Search.Establishments.Edge.Node.self,
              Place_establishment.self
            ] }

            public var id: String { __data["id"] }
            public var address: String? { __data["address"] }
            public var city: String? { __data["city"] }
            public var description: String? { __data["description"] }
            public var emoji: String { __data["emoji"] }
            public var slug: String { __data["slug"] }
            public var streetAddress: String? { __data["streetAddress"] }
            public var title: String { __data["title"] }
            public var type: GraphQLEnum<HighForThisAPI.EstablishmentType> { __data["type"] }
            public var website: String? { __data["website"] }
            public var coordinates: Coordinates? { __data["coordinates"] }
            public var cuisine: Cuisine? { __data["cuisine"] }
            public var neighborhood: Neighborhood? { __data["neighborhood"] }

            public struct Fragments: FragmentContainer {
              @_spi(Unsafe) public let __data: DataDict
              @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

              public var place_establishment: Place_establishment { _toFragment() }
            }

            public typealias Coordinates = Place_establishment.Coordinates

            public typealias Cuisine = Place_establishment.Cuisine

            public typealias Neighborhood = Place_establishment.Neighborhood
          }
        }

        /// Search.Establishments.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Establishments.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }

      /// Search.Podcasts
      ///
      /// Parent Type: `PodcastConnection`
      nonisolated public struct Podcasts: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PodcastConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Podcasts.self
        ] }

        public var count: Int { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Podcasts.Edge
        ///
        /// Parent Type: `PodcastEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PodcastEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Podcasts.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Podcasts.Edge.Node
          ///
          /// Parent Type: `Podcast`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Podcast }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .field("id", String.self),
              .field("date", Double?.self),
              .field("description", String.self),
              .field("title", String.self),
              .field("audio", Audio?.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              SearchQuery.Data.Search.Podcasts.Edge.Node.self
            ] }

            public var id: String { __data["id"] }
            public var date: Double? { __data["date"] }
            public var description: String { __data["description"] }
            public var title: String { __data["title"] }
            public var audio: Audio? { __data["audio"] }

            /// Search.Podcasts.Edge.Node.Audio
            ///
            /// Parent Type: `AudioUpload`
            nonisolated public struct Audio: HighForThisAPI.SelectionSet {
              @_spi(Unsafe) public let __data: DataDict
              @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

              @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.AudioUpload }
              @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
                .field("__typename", String.self),
                .field("id", String.self),
                .field("duration", Double?.self),
              ] }
              @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
                SearchQuery.Data.Search.Podcasts.Edge.Node.Audio.self
              ] }

              public var id: String { __data["id"] }
              public var duration: Double? { __data["duration"] }
            }
          }
        }

        /// Search.Podcasts.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Podcasts.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }

      /// Search.Posts
      ///
      /// Parent Type: `PostConnection`
      nonisolated public struct Posts: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PostConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Posts.self
        ] }

        public var count: Int { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Posts.Edge
        ///
        /// Parent Type: `PostEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PostEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Posts.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Posts.Edge.Node
          ///
          /// Parent Type: `Post`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Post }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .field("id", String.self),
              .field("date", Double?.self),
              .field("slug", String.self),
              .field("summary", String?.self),
              .field("title", String.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              SearchQuery.Data.Search.Posts.Edge.Node.self
            ] }

            public var id: String { __data["id"] }
            public var date: Double? { __data["date"] }
            public var slug: String { __data["slug"] }
            public var summary: String? { __data["summary"] }
            public var title: String { __data["title"] }
          }
        }

        /// Search.Posts.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Posts.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }

      /// Search.Shows
      ///
      /// Parent Type: `ShowConnection`
      nonisolated public struct Shows: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ShowConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int?.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Shows.self
        ] }

        public var count: Int? { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Shows.Edge
        ///
        /// Parent Type: `ShowEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.ShowEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Shows.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Shows.Edge.Node
          ///
          /// Parent Type: `Show`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Show }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .fragment(ShowList_show.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              SearchQuery.Data.Search.Shows.Edge.Node.self,
              ShowList_show.self
            ] }

            public var id: String { __data["id"] }
            public var title: String? { __data["title"] }
            public var artists: [Artist] { __data["artists"] }
            public var schedule: Schedule { __data["schedule"] }
            public var venue: Venue { __data["venue"] }

            public struct Fragments: FragmentContainer {
              @_spi(Unsafe) public let __data: DataDict
              @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

              public var showList_show: ShowList_show { _toFragment() }
            }

            public typealias Artist = ShowList_show.Artist

            public typealias Schedule = ShowList_show.Schedule

            public typealias Venue = ShowList_show.Venue
          }
        }

        /// Search.Shows.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Shows.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }

      /// Search.Venues
      ///
      /// Parent Type: `VenueConnection`
      nonisolated public struct Venues: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.VenueConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Venues.self
        ] }

        public var count: Int { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Venues.Edge
        ///
        /// Parent Type: `VenueEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.VenueEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Venues.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Venues.Edge.Node
          ///
          /// Parent Type: `Venue`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Venue }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .field("id", String.self),
              .field("city", String?.self),
              .field("name", String.self),
              .field("slug", String.self),
              .field("state", String?.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              SearchQuery.Data.Search.Venues.Edge.Node.self
            ] }

            public var id: String { __data["id"] }
            public var city: String? { __data["city"] }
            public var name: String { __data["name"] }
            public var slug: String { __data["slug"] }
            public var state: String? { __data["state"] }
          }
        }

        /// Search.Venues.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Venues.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }

      /// Search.Videos
      ///
      /// Parent Type: `VideoConnection`
      nonisolated public struct Videos: HighForThisAPI.SelectionSet {
        @_spi(Unsafe) public let __data: DataDict
        @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

        @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.VideoConnection }
        @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
          .field("__typename", String.self),
          .field("count", Int.self),
          .field("edges", [Edge].self),
          .field("pageInfo", PageInfo.self),
        ] }
        @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
          SearchQuery.Data.Search.Videos.self
        ] }

        public var count: Int { __data["count"] }
        public var edges: [Edge] { __data["edges"] }
        public var pageInfo: PageInfo { __data["pageInfo"] }

        /// Search.Videos.Edge
        ///
        /// Parent Type: `VideoEdge`
        nonisolated public struct Edge: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.VideoEdge }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("node", Node.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Videos.Edge.self
          ] }

          public var node: Node { __data["node"] }

          /// Search.Videos.Edge.Node
          ///
          /// Parent Type: `Video`
          nonisolated public struct Node: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Video }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .fragment(Video_video.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              SearchQuery.Data.Search.Videos.Edge.Node.self,
              Video_video.self
            ] }

            public var id: String { __data["id"] }
            public var dataId: String { __data["dataId"] }
            public var title: String { __data["title"] }
            public var thumbnails: [Thumbnail] { __data["thumbnails"] }

            public struct Fragments: FragmentContainer {
              @_spi(Unsafe) public let __data: DataDict
              @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

              public var video_video: Video_video { _toFragment() }
            }

            public typealias Thumbnail = Video_video.Thumbnail
          }
        }

        /// Search.Videos.PageInfo
        ///
        /// Parent Type: `PageInfo`
        nonisolated public struct PageInfo: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.PageInfo }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("endCursor", String?.self),
            .field("hasNextPage", Bool?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            SearchQuery.Data.Search.Videos.PageInfo.self
          ] }

          public var endCursor: String? { __data["endCursor"] }
          public var hasNextPage: Bool? { __data["hasNextPage"] }
        }
      }
    }
  }
}
