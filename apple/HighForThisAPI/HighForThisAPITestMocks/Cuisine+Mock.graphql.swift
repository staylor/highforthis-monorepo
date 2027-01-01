// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class Cuisine: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.Cuisine
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<Cuisine>>

  public struct MockFields: Sendable {
    @Field<String>("emoji") public var emoji
    @Field<String>("id") public var id
    @Field<String>("name") public var name
    @Field<String>("slug") public var slug
  }
}

public extension Mock where O == Cuisine {
  convenience init(
    emoji: String = "",
    id: String = "",
    name: String = "",
    slug: String = ""
  ) {
    self.init()
    _setScalar(emoji, for: \.emoji)
    _setScalar(id, for: \.id)
    _setScalar(name, for: \.name)
    _setScalar(slug, for: \.slug)
  }
}
