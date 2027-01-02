// @generated
// This file was automatically generated and should not be edited.

@_exported import ApolloAPI
@_spi(Execution) @_spi(Unsafe) import ApolloAPI

nonisolated public struct PlacesQuery: GraphQLQuery {
  public static let operationName: String = "Places"
  public static let operationDocument: ApolloAPI.OperationDocument = .init(
    definition: .init(
      #"query Places($after: String, $first: Int!) { establishments(after: $after, first: $first) { __typename edges { __typename node { __typename ...Place_establishment } } pageInfo { __typename endCursor hasNextPage } } }"#,
      fragments: [Place_establishment.self]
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
            .fragment(Place_establishment.self),
          ] }
          @_spi(Execution) public static var __fulfilledFragments: [any ApolloAPI.SelectionSet.Type] { [
            PlacesQuery.Data.Establishments.Edge.Node.self,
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
