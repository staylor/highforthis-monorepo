import Foundation

/// A link to a page on `highforthis.com`, in any of the site's languages, mapped to the screen that shows it in the app.
nonisolated enum WebDeepLink: Equatable, Sendable {
    case shows
    case show(id: String)
    /// The shows we've been to, in the most recent year when the link doesn't say which.
    case history(year: Int? = nil)
    case stats(StatsSubject)
    case artist(slug: String)
    case venue(slug: String)
    case posts
    case post(slug: String)
    case podcast
    case podcastEpisode(id: String)
    case videos(year: Int? = nil)
    /// The places, or with `listed`, the list of those the filters leave.
    case places(PlaceKind, PlaceFilters = PlaceFilters(), listed: Bool = false)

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

        if segments.first == "places", segments.count <= 2 {
            guard let kind = segments.count == 1 ? .all : PlaceKind(rawValue: segments[1]), segments.count == 1 || kind != .all else {
                return nil
            }
            func parameter(_ name: String) -> String? {
                components.queryItems?.first { $0.name == name }?.value.flatMap { $0.isEmpty ? nil : $0 }
            }
            let filters = PlaceFilters(cuisine: parameter("cuisine"), neighborhood: parameter("neighborhood"))
            self = .places(kind, filters, listed: !filters.isEmpty || parameter("view") == "all")
            return
        }

        switch segments.count {
        case 0:
            self = .shows
        case 1:
            switch segments[0] {
            case "shows": self = .shows
            case "posts": self = .posts
            case "podcast": self = .podcast
            case "videos": self = .videos()
            default: return nil
            }
        case 2:
            let second = segments[1]
            guard !second.isEmpty else { return nil }
            switch segments[0] {
            case "shows":
                switch second {
                case "list": self = .shows
                case "history": self = .history()
                case "stats": self = .stats(.artists)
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
                guard let year = Self.year(second) else { return nil }
                self = .videos(year: year)
            default:
                return nil
            }
        case 3:
            switch (segments[0], segments[1], segments[2]) {
            case ("shows", "history", let segment):
                guard let year = Self.year(segment) else { return nil }
                self = .history(year: year)
            case ("shows", "stats", "artist"):
                self = .stats(.artists)
            case ("shows", "stats", "venue"):
                self = .stats(.venues)
            default:
                return nil
            }
        default:
            return nil
        }
    }

    private static func year(_ value: String) -> Int? {
        value.count == 4 && value.allSatisfy(\.isASCIIWholeNumber) ? Int(value) : nil
    }
}

extension Character {
    nonisolated fileprivate var isASCIIWholeNumber: Bool {
        asciiValue.map { (48...57).contains($0) } ?? false
    }
}
