// @generated
// This file was automatically generated and should not be edited.

@_exported import ApolloAPI
@_spi(Execution) @_spi(Unsafe) import ApolloAPI

nonisolated public struct PlacesQuery: GraphQLQuery {
  public static let operationName: String = "Places"
  public static let operationDocument: ApolloAPI.OperationDocument = .init(
    definition: .init(
      #"query Places($after: String, $first: Int!) { establishments(after: $after, first: $first) { __typename edges { __typename node { __typename id address city description emoji slug streetAddress title type website coordinates { __typename latitude longitude } cuisine { __typename id emoji name slug } neighborhood { __typename id name slug } } } pageInfo { __typename endCursor hasNextPage } } }"#
    ))

  public var after: GraphQLNullable<String>
  public var first: Int32

  public init(
    after: GraphQLNullable<String>,
    first: Int32
  ) {
    self.after = after
    self.first = first
  }

  @_spi(Unsafe) public var __variables: Variables? { [
    "after": after,
    "first": first
  ] }

  nonisolated public struct Data: HighForThisAPI.SelectionSet {
    @_spi(Unsafe) public let __data: DataDict
    @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

    @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Query }
    @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
      .field("establishments", Establishments?.self, arguments: [
        "after": .variable("after"),
        "first": .variable("first")
      ]),
    ] }
    @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
      PlacesQuery.Data.self
    ] }

    public var establishments: Establishments? { __data["establishments"] }

    /// Establishments
    ///
    /// Parent Type: `EstablishmentConnection`
    nonisolated public struct Establishments: HighForThisAPI.SelectionSet {
      @_spi(Unsafe) public let __data: DataDict
      @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

      @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.EstablishmentConnection }
      @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
        .field("__typename", String.self),
        .field("edges", [Edge].self),
        .field("pageInfo", PageInfo.self),
      ] }
      @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
        PlacesQuery.Data.Establishments.self
      ] }

      public var edges: [Edge] { __data["edges"] }
      public var pageInfo: PageInfo { __data["pageInfo"] }

      /// Establishments.Edge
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
          PlacesQuery.Data.Establishments.Edge.self
        ] }

        public var node: Node { __data["node"] }

        /// Establishments.Edge.Node
        ///
        /// Parent Type: `Establishment`
        nonisolated public struct Node: HighForThisAPI.SelectionSet {
          @_spi(Unsafe) public let __data: DataDict
          @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

          @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Establishment }
          @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
            .field("__typename", String.self),
            .field("id", String.self),
            .field("address", String?.self),
            .field("city", String?.self),
            .field("description", String?.self),
            .field("emoji", String.self),
            .field("slug", String.self),
            .field("streetAddress", String?.self),
            .field("title", String.self),
            .field("type", GraphQLEnum<HighForThisAPI.EstablishmentType>.self),
            .field("website", String?.self),
            .field("coordinates", Coordinates?.self),
            .field("cuisine", Cuisine?.self),
            .field("neighborhood", Neighborhood?.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            PlacesQuery.Data.Establishments.Edge.Node.self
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

          /// Establishments.Edge.Node.Coordinates
          ///
          /// Parent Type: `EstablishmentCoordinates`
          nonisolated public struct Coordinates: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.EstablishmentCoordinates }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .field("latitude", Double?.self),
              .field("longitude", Double?.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              PlacesQuery.Data.Establishments.Edge.Node.Coordinates.self
            ] }

            public var latitude: Double? { __data["latitude"] }
            public var longitude: Double? { __data["longitude"] }
          }

          /// Establishments.Edge.Node.Cuisine
          ///
          /// Parent Type: `Cuisine`
          nonisolated public struct Cuisine: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Cuisine }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .field("id", String.self),
              .field("emoji", String.self),
              .field("name", String.self),
              .field("slug", String.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              PlacesQuery.Data.Establishments.Edge.Node.Cuisine.self
            ] }

            public var id: String { __data["id"] }
            public var emoji: String { __data["emoji"] }
            public var name: String { __data["name"] }
            public var slug: String { __data["slug"] }
          }

          /// Establishments.Edge.Node.Neighborhood
          ///
          /// Parent Type: `Neighborhood`
          nonisolated public struct Neighborhood: HighForThisAPI.SelectionSet {
            @_spi(Unsafe) public let __data: DataDict
            @_spi(Unsafe) public init(_dataDict: DataDict) { __data = _dataDict }

            @_spi(Execution) public static var __parentType: any ApolloAPI.ParentType { HighForThisAPI.Objects.Neighborhood }
            @_spi(Execution) public static var __selections: [ApolloAPI.Selection] { [
              .field("__typename", String.self),
              .field("id", String.self),
              .field("name", String.self),
              .field("slug", String.self),
            ] }
            @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
              PlacesQuery.Data.Establishments.Edge.Node.Neighborhood.self
            ] }

            public var id: String { __data["id"] }
            public var name: String { __data["name"] }
            public var slug: String { __data["slug"] }
          }
        }
      }

      /// Establishments.PageInfo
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
          PlacesQuery.Data.Establishments.PageInfo.self
        ] }

        public var endCursor: String? { __data["endCursor"] }
        public var hasNextPage: Bool? { __data["hasNextPage"] }
      }
    }
  }
}
