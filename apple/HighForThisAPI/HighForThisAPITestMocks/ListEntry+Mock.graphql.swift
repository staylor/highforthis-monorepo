// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class ListEntry: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.ListEntry
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<ListEntry>>

  public struct MockFields: Sendable {
    @Field<Int>("format") public var format
    @Field<GraphQLEnum<HighForThisAPI.ListType>>("listType") public var listType
    @Field<Int>("parentIndex") public var parentIndex
    @Field<Int>("start") public var start
    @Field<String>("text") public var text
    @Field<String>("type") public var type
  }
}

public extension Mock where O == ListEntry {
  convenience init(
    format: Int? = nil,
    listType: GraphQLEnum<HighForThisAPI.ListType>? = nil,
    parentIndex: Int? = nil,
    start: Int? = nil,
    text: String? = nil,
    type: String = ""
  ) {
    self.init()
    _setScalar(format, for: \.format)
    _setScalar(listType, for: \.listType)
    _setScalar(parentIndex, for: \.parentIndex)
    _setScalar(start, for: \.start)
    _setScalar(text, for: \.text)
    _setScalar(type, for: \.type)
  }
}
