// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class Establishment: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.Establishment
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<Establishment>>

  public struct MockFields: Sendable {
    @Field<String>("address") public var address
    @Field<String>("city") public var city
    @Field<EstablishmentCoordinates>("coordinates") public var coordinates
    @Field<Cuisine>("cuisine") public var cuisine
    @Field<String>("description") public var description
    @Field<String>("emoji") public var emoji
    @Field<String>("id") public var id
    @Field<Neighborhood>("neighborhood") public var neighborhood
    @Field<String>("slug") public var slug
    @Field<String>("streetAddress") public var streetAddress
    @Field<String>("title") public var title
    @Field<GraphQLEnum<HighForThisAPI.EstablishmentType>>("type") public var type
    @Field<String>("website") public var website
  }
}

public extension Mock where O == Establishment {
  convenience init(
    address: String? = nil,
    city: String? = nil,
    coordinates: Mock<EstablishmentCoordinates>? = nil,
    cuisine: Mock<Cuisine>? = nil,
    description: String? = nil,
    emoji: String = "",
    id: String = "",
    neighborhood: Mock<Neighborhood>? = nil,
    slug: String = "",
    streetAddress: String? = nil,
    title: String = "",
    type: GraphQLEnum<HighForThisAPI.EstablishmentType> = .case(.bar),
    website: String? = nil
  ) {
    self.init()
    _setScalar(address, for: \.address)
    _setScalar(city, for: \.city)
    _setEntity(coordinates, for: \.coordinates)
    _setEntity(cuisine, for: \.cuisine)
    _setScalar(description, for: \.description)
    _setScalar(emoji, for: \.emoji)
    _setScalar(id, for: \.id)
    _setEntity(neighborhood, for: \.neighborhood)
    _setScalar(slug, for: \.slug)
    _setScalar(streetAddress, for: \.streetAddress)
    _setScalar(title, for: \.title)
    _setScalar(type, for: \.type)
    _setScalar(website, for: \.website)
  }
}
