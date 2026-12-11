import Foundation

/// The servers the app talks to, from the `GRAPHQL_ENDPOINT` and `UPLOADS_URL` build settings by way of Info.plist.
nonisolated enum AppConfiguration {
    static let graphQLEndpoint = url(forInfoDictionaryKey: "GraphQLEndpoint")
    static let uploadsURL = url(forInfoDictionaryKey: "UploadsURL")

    /// Where the CMS stores an upload, or nil when `destination` or `fileName` leaves the uploads root.
    static func uploadURL(destination: String, fileName: String) -> URL? {
        #if DEBUG
        if UITestFixtures.isEnabled, destination == "ui-test" { return UITestFixtures.mediaURL(fileName) }
        #endif
        let folders = destination.split(separator: "/").map(String.init)
        guard isSafeSegment(fileName), !fileName.contains("/"), folders.allSatisfy(isSafeSegment) else {
            return nil
        }
        return folders.reduce(uploadsURL) { $0.appending(component: $1, directoryHint: .isDirectory) }
            .appending(component: fileName, directoryHint: .notDirectory)
    }

    private static func isSafeSegment(_ segment: String) -> Bool {
        !segment.isEmpty && segment != "." && segment != ".." && !segment.contains("\\")
    }

    private static func url(forInfoDictionaryKey key: String) -> URL {
        guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String, let url = URL.webURL(value) else {
            preconditionFailure("Info.plist has no URL for \(key)")
        }
        return url
    }
}
