// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class EstablishmentEdge: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.EstablishmentEdge
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<EstablishmentEdge>>

  public struct MockFields: Sendable {
    @Field<Establishment>("node") public var node
  }
}

public extension Mock where O == EstablishmentEdge {
  convenience init(
    node: Mock<Establishment> = Mock<Establishment>()
  ) {
    self.init()
    _setEntity(node, for: \.node)
  }
}
