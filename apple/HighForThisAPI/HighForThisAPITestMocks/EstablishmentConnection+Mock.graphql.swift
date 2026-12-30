// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class EstablishmentConnection: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.EstablishmentConnection
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<EstablishmentConnection>>

  public struct MockFields: Sendable {
    @Field<[EstablishmentEdge]>("edges") public var edges
    @Field<PageInfo>("pageInfo") public var pageInfo
  }
}

public extension Mock where O == EstablishmentConnection {
  convenience init(
    edges: [Mock<EstablishmentEdge>] = [],
    pageInfo: Mock<PageInfo> = Mock<PageInfo>()
  ) {
    self.init()
    _setList(edges, for: \.edges)
    _setEntity(pageInfo, for: \.pageInfo)
  }
}
