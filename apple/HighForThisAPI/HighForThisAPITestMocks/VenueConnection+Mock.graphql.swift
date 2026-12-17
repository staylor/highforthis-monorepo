// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class VenueConnection: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.VenueConnection
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<VenueConnection>>

  public struct MockFields: Sendable {
    @Field<Int>("count") public var count
    @Field<[VenueEdge]>("edges") public var edges
    @Field<PageInfo>("pageInfo") public var pageInfo
  }
}

public extension Mock where O == VenueConnection {
  convenience init(
    count: Int = 0,
    edges: [Mock<VenueEdge>] = [],
    pageInfo: Mock<PageInfo> = Mock<PageInfo>()
  ) {
    self.init()
    _setScalar(count, for: \.count)
    _setList(edges, for: \.edges)
    _setEntity(pageInfo, for: \.pageInfo)
  }
}
