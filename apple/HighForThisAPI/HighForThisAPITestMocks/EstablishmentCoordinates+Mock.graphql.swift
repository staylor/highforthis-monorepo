// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class EstablishmentCoordinates: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.EstablishmentCoordinates
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<EstablishmentCoordinates>>

  public struct MockFields: Sendable {
    @Field<Double>("latitude") public var latitude
    @Field<Double>("longitude") public var longitude
  }
}

public extension Mock where O == EstablishmentCoordinates {
  convenience init(
    latitude: Double? = nil,
    longitude: Double? = nil
  ) {
    self.init()
    _setScalar(latitude, for: \.latitude)
    _setScalar(longitude, for: \.longitude)
  }
}
