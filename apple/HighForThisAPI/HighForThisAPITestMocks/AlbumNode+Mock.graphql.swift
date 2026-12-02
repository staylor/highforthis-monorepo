// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class AlbumNode: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.AlbumNode
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<AlbumNode>>

  public struct MockFields: Sendable {
    @Field<AppleMusicAlbum>("album") public var album
    @Field<String>("albumId") public var albumId
    @Field<String>("artistName") public var artistName
    @Field<String>("name") public var name
    @Field<String>("url") public var url
  }
}

public extension Mock where O == AlbumNode {
  convenience init(
    album: Mock<AppleMusicAlbum>? = nil,
    albumId: String? = nil,
    artistName: String? = nil,
    name: String? = nil,
    url: String? = nil
  ) {
    self.init()
    _setEntity(album, for: \.album)
    _setScalar(albumId, for: \.albumId)
    _setScalar(artistName, for: \.artistName)
    _setScalar(name, for: \.name)
    _setScalar(url, for: \.url)
  }
}
