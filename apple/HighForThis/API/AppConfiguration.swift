import Foundation

/// The servers the app talks to, from the `GRAPHQL_ENDPOINT`, `UPLOADS_URL` and `SITE_URL` build settings by way of
/// Info.plist.
nonisolated enum AppConfiguration {
    static let graphQLEndpoint = url(forInfoDictionaryKey: "GraphQLEndpoint")
    static let uploadsURL = url(forInfoDictionaryKey: "UploadsURL")
    #if os(watchOS)
    private static let siteURL = url(forInfoDictionaryKey: "SiteURL")
    #endif

    /// Where to download an upload from, or nil when `destination` or `fileName` leaves the uploads root.
    static func uploadURL(destination: String, fileName: String) -> URL? {
        #if DEBUG
        if UITestFixtures.isEnabled, destination == "ui-test" { return UITestFixtures.mediaURL(fileName) }
        #endif
        let folders = destination.split(separator: "/").map(String.init)
        guard isSafeSegment(fileName), !fileName.contains("/"), folders.allSatisfy(isSafeSegment) else {
            return nil
        }
        #if os(watchOS)
        // A watch can't decode WebP or AVIF, so the website makes it a JPEG of either.
        let needsJPEG = [".webp", ".avif"].contains(where: fileName.hasSuffix)
        let root = needsJPEG ? siteURL.appending(path: "img/jpeg/440", directoryHint: .isDirectory) : uploadsURL
        #else
        let root = uploadsURL
        #endif
        return folders.reduce(root) { $0.appending(component: $1, directoryHint: .isDirectory) }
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
