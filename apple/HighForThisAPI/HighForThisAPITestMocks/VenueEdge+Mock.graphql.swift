// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class VenueEdge: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.VenueEdge
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<VenueEdge>>

  public struct MockFields: Sendable {
    @Field<Venue>("node") public var node
  }
}

public extension Mock where O == VenueEdge {
  convenience init(
    node: Mock<Venue> = Mock<Venue>()
  ) {
    self.init()
    _setEntity(node, for: \.node)
  }
}
