// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class ArtistEdge: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.ArtistEdge
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<ArtistEdge>>

  public struct MockFields: Sendable {
    @Field<Artist>("node") public var node
  }
}

public extension Mock where O == ArtistEdge {
  convenience init(
    node: Mock<Artist> = Mock<Artist>()
  ) {
    self.init()
    _setEntity(node, for: \.node)
  }
}
