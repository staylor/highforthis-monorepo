// @generated
// This file was automatically generated and should not be edited.

import ApolloTestSupport
@testable import HighForThisAPI

nonisolated public final class AppleMusicAlbum: MockObject {
  public static let objectType: ApolloAPI.Object = HighForThisAPI.Objects.AppleMusicAlbum
  public static let _mockFields = MockFields()
  public typealias MockValueCollectionType = Array<Mock<AppleMusicAlbum>>

  public struct MockFields: Sendable {
    @Field<String>("artistName") public var artistName
    @Field<AppleMusicArtwork>("artwork") public var artwork
    @Field<String>("cover") public var cover
    @Field<String>("id") public var id
    @Field<String>("name") public var name
    @Field<String>("url") public var url
  }
}

public extension Mock where O == AppleMusicAlbum {
  convenience init(
    artistName: String = "",
    artwork: Mock<AppleMusicArtwork> = Mock<AppleMusicArtwork>(),
    cover: String = "",
    id: String = "",
    name: String = "",
    url: String? = nil
  ) {
    self.init()
    _setScalar(artistName, for: \.artistName)
    _setEntity(artwork, for: \.artwork)
    _setScalar(cover, for: \.cover)
    _setScalar(id, for: \.id)
    _setScalar(name, for: \.name)
    _setScalar(url, for: \.url)
  }
}
