import Foundation

/// A link to a page on `highforthis.com`, in any of the site's languages, mapped to the screen that shows it in the app.
nonisolated enum WebDeepLink: Equatable, Sendable {
    case shows
    case show(id: String)
    case history
    case stats
    case artist(slug: String)
    case venue(slug: String)
    case posts
    case post(slug: String)
    case podcast
    case podcastEpisode(id: String)
    case videos

    private static let supportedHosts: Set<String> = ["highforthis.com", "www.highforthis.com"]

    init?(url: URL) {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
            let scheme = components.scheme?.lowercased(),
            scheme == "https" || scheme == "http",
            let host = components.host?.lowercased(),
            Self.supportedHosts.contains(host)
        else { return nil }

        // URLComponents.path is already percent-decoded. Split out empty segments and trailing slashes.
        var segments = components.path.split(separator: "/").map(String.init)
        if let first = segments.first, first != "en", AppLanguage.formats.keys.contains(first) {
            segments.removeFirst()
        }

        switch segments.count {
        case 0:
            self = .shows
        case 1:
            switch segments[0] {
            case "shows": self = .shows
            case "posts": self = .posts
            case "podcast": self = .podcast
            case "videos": self = .videos
            default: return nil
            }
        case 2:
            let second = segments[1]
            guard !second.isEmpty else { return nil }
            switch segments[0] {
            case "shows":
                switch second {
                case "list": self = .shows
                case "history": self = .history
                case "stats": self = .stats
                default: self = .show(id: second)
                }
            case "artist":
                self = .artist(slug: second)
            case "venue":
                self = .venue(slug: second)
            case "post":
                self = .post(slug: second)
            case "podcast":
                self = .podcastEpisode(id: second)
            case "videos":
                guard Self.isYear(second) else { return nil }
                self = .videos
            case "video":
                self = .videos
            default:
                return nil
            }
        case 3:
            switch (segments[0], segments[1], segments[2]) {
            case ("shows", "history", let year) where Self.isYear(year):
                self = .history
            case ("shows", "stats", "artist"), ("shows", "stats", "venue"):
                self = .stats
            default:
                return nil
            }
        default:
            return nil
        }
    }

    private static func isYear(_ value: String) -> Bool {
        value.count == 4 && value.allSatisfy(\.isASCIIWholeNumber)
    }
}

extension Character {
    nonisolated fileprivate var isASCIIWholeNumber: Bool {
        asciiValue.map { (48...57).contains($0) } ?? false
    }
}
