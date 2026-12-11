// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class FileUpload: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.FileUpload
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<FileUpload>>

  public struct MockFields: Sendable {
    @Field<String>("id") public var id
  }
}

public extension Mock where O == FileUpload {
  convenience init(
    id: String = ""
  ) {
    self.init()
    _setScalar(id, for: \.id)
  }
}
