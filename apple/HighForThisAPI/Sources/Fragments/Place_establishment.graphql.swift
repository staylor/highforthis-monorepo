// @generated
// This file was automatically generated and should not be edited.

@_exported import ApolloAPI
@_spi(Execution) @_spi(Unsafe) import ApolloAPI

nonisolated public struct Place_establishment: HighForThisAPI.SelectionSet, Fragment {
  public static var fragmentDefinition: StaticString {
    #"fragment Place_establishment on Establishment { __typename id address city description emoji slug streetAddress title type website coordinates { __typename latitude longitude } cuisine { __typename id emoji name slug } neighborhood { __typename id name slug } }"#
  }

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

  /// Coordinates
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
      Place_establishment.Coordinates.self
    ] }

    public var latitude: Double? { __data["latitude"] }
    public var longitude: Double? { __data["longitude"] }
  }

  /// Cuisine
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
      Place_establishment.Cuisine.self
    ] }

    public var id: String { __data["id"] }
    public var emoji: String { __data["emoji"] }
    public var name: String { __data["name"] }
    public var slug: String { __data["slug"] }
  }

  /// Neighborhood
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
      Place_establishment.Neighborhood.self
    ] }

    public var id: String { __data["id"] }
    public var name: String { __data["name"] }
    public var slug: String { __data["slug"] }
  }
}
