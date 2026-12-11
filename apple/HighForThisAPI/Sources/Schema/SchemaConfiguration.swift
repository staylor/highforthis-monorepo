// @generated
// This file was automatically generated and can be edited to
// provide custom configuration for a generated GraphQL schema.
//
// Any changes to this file will not be overwritten by future
// code generation execution.

import ApolloAPI

nonisolated public enum SchemaConfiguration: ApolloAPI.SchemaConfiguration {
  public static func cacheKeyInfo(for type: ApolloAPI.Object, object: ApolloAPI.ObjectData) -> CacheKeyInfo? {
    // Every entity in the schema has a unique `id`, except `AppleMusicData`, whose `id` is an Apple Music
    // catalog ID that more than one artist record can share.
    guard type != Objects.AppleMusicData else { return nil }
    return try? CacheKeyInfo(jsonValue: object["id"])
  }
}
