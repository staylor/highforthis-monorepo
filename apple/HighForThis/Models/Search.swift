import Apollo
import Foundation
import HighForThisAPI
import Observation
import os

/// A kind of thing a search finds, in the order the results have them, as on the website.
nonisolated enum SearchKind: CaseIterable, Hashable {
    case artists, venues, places, shows, videos, posts, podcasts

    /// The kinds this device has a screen for. Apple TV can't open YouTube, so it has no videos.
    static let available: [SearchKind] = {
        #if os(tvOS)
        allCases.filter { $0 != .videos }
        #else
        allCases
        #endif
    }()

    var title: LocalizedStringResource {
        switch self {
        case .artists: "artists"
        case .venues: "venues"
        case .places: "places"
        case .shows: "shows"
        case .videos: "videos"
        case .posts: "posts"
        case .podcasts: "podcastEpisodes"
        }
    }
}

/// All the results of one kind, which a search with more than it has room for links to.
nonisolated struct SearchFilter: Hashable {
    let text: String
    let kind: SearchKind
}

/// Something a search found.
nonisolated enum SearchResult: FeedItem, Identifiable {
    case artist(SearchQuery.Data.Search.Artists.Edge.Node)
    case venue(SearchQuery.Data.Search.Venues.Edge.Node)
    case place(PlaceSummary)
    case show(ShowList_show)
    case video(Video_video)
    case post(SearchQuery.Data.Search.Posts.Edge.Node)
    case podcast(SearchQuery.Data.Search.Podcasts.Edge.Node)

    var id: String {
        switch self {
        case .artist(let artist): artist.id
        case .venue(let venue): venue.id
        case .place(let place): place.id
        case .show(let show): show.id
        case .video(let video): video.id
        case .post(let post): post.id
        case .podcast(let podcast): podcast.id
        }
    }
}

/// The first few results of one kind, and how many there are in all.
nonisolated struct SearchGroup: Identifiable {
    let kind: SearchKind
    let count: Int
    let results: [SearchResult]

    var id: SearchKind { kind }
    var hasMore: Bool { count > results.count }
}

/// What a search found: each kind that has something, with its first few results.
nonisolated struct SearchMatches {
    /// Whether nothing matched what was typed, so these are only the names spelled most like it.
    let isFuzzy: Bool
    let groups: [SearchGroup]

    init(_ search: SearchQuery.Data.Search) {
        isFuzzy = search.fuzzy
        groups = SearchKind.available.compactMap { kind in
            let page = search.page(of: kind)
            return page.items.isEmpty ? nil : SearchGroup(kind: kind, count: search.count(of: kind), results: page.items)
        }
    }
}

nonisolated extension SearchQuery {
    /// How many of each kind the search screen shows, before View All.
    static let previewCount: Int32 = 4
    private static let pageCount: Int32 = 20

    /// A few of every kind.
    init(preview text: String) {
        self.init(text) { SearchKind.available.contains($0) ? Self.previewCount : 0 }
    }

    /// A page of one kind, after the cursor when there is one.
    init(_ filter: SearchFilter, after cursor: String?) {
        self.init(filter.text, after: cursor) { $0 == filter.kind ? Self.pageCount : 0 }
    }

    /// A page size of 0 still counts matches. Exclude videos from ranking on TV even when paging through another kind.
    private init(_ text: String, after cursor: String? = nil, first: (SearchKind) -> Int32) {
        self.init(
            after: cursor ?? .none, artists: first(.artists), establishments: first(.places),
            includeVideos: SearchKind.available.contains(.videos), podcasts: first(.podcasts), posts: first(.posts), query: text,
            shows: first(.shows), venues: first(.venues), videos: first(.videos))
    }
}

nonisolated extension SearchQuery.Data.Search {
    func count(of kind: SearchKind) -> Int {
        let count =
            switch kind {
            case .artists: artists.count
            case .venues: venues.count
            case .places: establishments.count
            case .shows: shows.count
            case .videos: videos.count
            case .posts: posts.count
            case .podcasts: podcasts.count
            }
        return count ?? 0
    }

    func page(of kind: SearchKind) -> FeedPage<SearchResult> {
        switch kind {
        case .artists:
            FeedPage(
                items: artists.edges.map { .artist($0.node) }, endCursor: artists.pageInfo.endCursor,
                hasNextPage: artists.pageInfo.hasNextPage ?? false)
        case .venues:
            FeedPage(
                items: venues.edges.map { .venue($0.node) }, endCursor: venues.pageInfo.endCursor,
                hasNextPage: venues.pageInfo.hasNextPage ?? false)
        case .places:
            FeedPage(
                items: establishments.edges.map { .place(PlaceSummary($0.node.fragments.place_establishment)) },
                endCursor: establishments.pageInfo.endCursor, hasNextPage: establishments.pageInfo.hasNextPage ?? false)
        case .shows:
            FeedPage(
                items: shows.edges.map { .show($0.node.fragments.showList_show) }, endCursor: shows.pageInfo.endCursor,
                hasNextPage: shows.pageInfo.hasNextPage ?? false)
        case .videos:
            FeedPage(
                items: videos.edges.map { .video($0.node.fragments.video_video) }, endCursor: videos.pageInfo.endCursor,
                hasNextPage: videos.pageInfo.hasNextPage ?? false)
        case .posts:
            FeedPage(
                items: posts.edges.map { .post($0.node) }, endCursor: posts.pageInfo.endCursor,
                hasNextPage: posts.pageInfo.hasNextPage ?? false)
        case .podcasts:
            FeedPage(
                items: podcasts.edges.map { .podcast($0.node) }, endCursor: podcasts.pageInfo.endCursor,
                hasNextPage: podcasts.pageInfo.hasNextPage ?? false)
        }
    }
}

/// Searches as the reader types. It waits for a pause in the typing before it asks, so a word takes one request rather
/// than one a letter, and what it last found stays up until the next answer comes, so the list doesn't blink between
/// letters.
@Observable
final class LiveSearch {
    typealias Loader = (String, CachePolicy.Query.SingleResponse) async throws -> SearchMatches

    /// How long after the last letter it asks
    static let typingPause = Duration.milliseconds(300)

    /// What was typed for the matches it has. It's behind what's in the box while the next answer is on its way.
    private(set) var text = ""
    /// What it found, or nil before it has searched for anything.
    private(set) var matches: SearchMatches?
    private(set) var isLoading = false
    private(set) var error: (any Error)?

    @ObservationIgnored private let loader: Loader
    @ObservationIgnored private let pause: () async throws -> Void
    /// Counts the searches, so an answer knows whether another has started since it was asked for.
    @ObservationIgnored private var latest = 0

    init(
        loader: @escaping Loader = { text, policy in
            SearchMatches(try await ApolloClient.highForThis.data(for: SearchQuery(preview: text), cachePolicy: policy).search)
        },
        pause: @escaping () async throws -> Void = { try await Task.sleep(for: LiveSearch.typingPause) }
    ) {
        self.loader = loader
        self.pause = pause
    }

    /// Searches for what's in the box, in a task that the next letter cancels.
    func type(_ typed: String) async {
        let typed = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        // Nothing typed finds nothing, at once. What's already on the screen needn't be asked for again, as when the
        // reader comes back to it from a result.
        if typed.isEmpty { return clear() }
        if typed == text, error == nil, matches != nil {
            // Back to what's on the screen before the answer to another search came: that one isn't wanted now.
            latest += 1
            isLoading = false
            return
        }
        await search(for: typed, policy: .cacheFirst, afterPause: true)
    }

    /// Asks again for what's in the box: to retry after a failure, or for what has changed since.
    func reload(_ typed: String) async {
        let typed = typed.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !typed.isEmpty else { return }
        await search(for: typed, policy: .networkOnly, afterPause: false)
    }

    private func clear() {
        latest += 1
        text = ""
        matches = nil
        error = nil
        isLoading = false
    }

    private func search(for typed: String, policy: CachePolicy.Query.SingleResponse, afterPause: Bool) async {
        latest += 1
        let id = latest
        isLoading = true
        let result: Result<SearchMatches, any Error>
        do {
            if afterPause { try await pause() }
            result = .success(try await loader(typed, policy))
        } catch {
            result = .failure(error)
        }
        // Another search has started since, or the screen has gone: this answer isn't for what's in the box now.
        guard id == latest else { return }
        isLoading = false
        guard !Task.isCancelled else { return }
        switch result {
        case .success(let matches):
            text = typed
            self.matches = matches
            error = nil
        case .failure(let error):
            Logger.api.error("Search failed: \(error.localizedDescription, privacy: .public)")
            // What was found for other letters isn't what this was looking for.
            if text != typed { matches = nil }
            text = typed
            self.error = error
        }
    }
}
