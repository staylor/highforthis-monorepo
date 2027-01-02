import Apollo
import HighForThisAPI

nonisolated enum ShowKind: Hashable {
    case upcoming
    case history
}

nonisolated struct ShowFilter: Hashable {
    var kind: ShowKind
    var artist: String?
    var venue: String?
    /// The year to show. The History tab starts with the most recent year, which is nil until another is chosen.
    var year: Int?

    /// The History tab, which loads one year at a time, never every show we've been to. An artist's or a venue's
    /// shows are few enough to list whole.
    var isByYear: Bool { kind == .history && artist == nil && venue == nil }
}

nonisolated struct VideoFilter: Hashable {
    var year: Int?
}

nonisolated enum Unfiltered: Hashable {
    case all
}

typealias ShowFeed = CursorFeed<ShowFilter, ShowList_show>
typealias VideoFeed = CursorFeed<VideoFilter, Video_video>
typealias PostFeed = CursorFeed<Unfiltered, PostsQuery.Data.Posts.Edge.Node>
typealias PodcastFeed = CursorFeed<Unfiltered, PodcastsQuery.Data.Podcasts.Edge.Node>
#if !os(watchOS)
typealias SearchFeed = CursorFeed<SearchFilter, SearchResult>
/// Every place at once, which its screens filter themselves.
typealias PlaceFeed = CursorFeed<Unfiltered, PlaceSummary>
#endif

nonisolated extension ShowList_show: FeedItem {}
nonisolated extension Video_video: FeedItem {}
nonisolated extension PostsQuery.Data.Posts.Edge.Node: FeedItem {}
nonisolated extension PodcastsQuery.Data.Podcasts.Edge.Node: FeedItem {}

nonisolated extension ShowsQuery {
    /// A page of the shows a filter lists, after the cursor when there is one.
    init(_ filter: ShowFilter, after cursor: String?, refresh: Bool = false, needsYears: Bool = false) {
        self.init(
            after: cursor ?? .none,
            artist: filter.artist.map { EntityArg(slug: .some($0)) } ?? .none,
            attended: filter.kind == .history ? true : .none,
            // Enough for a year of the history in one request. Load More finishes one that has more.
            first: filter.isByYear ? 100 : 50,
            // The years are the same whichever year is shown, so switching years reuses them and refreshing reloads them.
            // A link can open the list on a year, before it has them.
            includeYears: cursor == nil && filter.kind == .history && (filter.year == nil || refresh || needsYears),
            latest: filter.kind == .upcoming ? true : .none,
            // GraphQL picks the most recent year, so the history needn't ask which years there are first.
            mostRecentYear: filter.isByYear && filter.year == nil ? true : .none,
            venue: filter.venue.map { EntityArg(slug: .some($0)) } ?? .none,
            year: filter.year.flatMap(Int32.init(exactly:)) ?? .none
        )
    }
}

enum Feeds {
    static func shows(client: ApolloClient = .highForThis) -> ShowFeed {
        weak var loaded: ShowFeed?
        let feed = ShowFeed { filter, cursor, policy in
            let query = ShowsQuery(filter, after: cursor, refresh: policy == .networkOnly, needsYears: loaded?.years.isEmpty ?? true)
            guard let shows = try await client.data(for: query, cachePolicy: policy).shows else { throw MissingDataError() }
            return FeedPage(
                items: shows.edges.map(\.node.fragments.showList_show),
                endCursor: shows.pageInfo.endCursor,
                hasNextPage: shows.pageInfo.hasNextPage ?? false,
                years: shows.years
            )
        }
        loaded = feed
        return feed
    }

    static func videos(client: ApolloClient = .highForThis) -> VideoFeed {
        VideoFeed { filter, cursor, policy in
            let query = VideosQuery(
                after: cursor ?? .none, first: 20, includeYears: cursor == nil, year: filter.year.flatMap(Int32.init(exactly:)) ?? .none
            )
            guard let videos = try await client.data(for: query, cachePolicy: policy).videos else { throw MissingDataError() }
            return FeedPage(
                items: videos.edges.map(\.node.fragments.video_video),
                endCursor: videos.pageInfo.endCursor,
                hasNextPage: videos.pageInfo.hasNextPage ?? false,
                years: videos.years
            )
        }
    }

    static func posts(client: ApolloClient = .highForThis) -> PostFeed {
        PostFeed { _, cursor, policy in
            guard let posts = try await client.data(for: PostsQuery(after: cursor ?? .none, first: 20), cachePolicy: policy).posts else {
                throw MissingDataError()
            }
            return FeedPage(
                items: posts.edges.map(\.node), endCursor: posts.pageInfo.endCursor, hasNextPage: posts.pageInfo.hasNextPage ?? false)
        }
    }

    static func podcasts(client: ApolloClient = .highForThis) -> PodcastFeed {
        PodcastFeed { _, cursor, policy in
            guard let podcasts = try await client.data(for: PodcastsQuery(after: cursor ?? .none, first: 20), cachePolicy: policy).podcasts
            else {
                throw MissingDataError()
            }
            return FeedPage(
                items: podcasts.edges.map(\.node), endCursor: podcasts.pageInfo.endCursor,
                hasNextPage: podcasts.pageInfo.hasNextPage ?? false)
        }
    }

    #if !os(watchOS)
    static func search(client: ApolloClient = .highForThis) -> SearchFeed {
        SearchFeed { filter, cursor, policy in
            try await client.data(for: SearchQuery(filter, after: cursor), cachePolicy: policy).search.page(of: filter.kind)
        }
    }

    /// Every page of the places as one, in the order of their names.
    static func places(client: ApolloClient = .highForThis) -> PlaceFeed {
        PlaceFeed { _, _, policy in
            var places: [PlaceSummary] = []
            var cursors: Set<String> = []
            var after: String?
            while true {
                let query = PlacesQuery(after: after ?? .none, first: 200)
                guard let page = try await client.data(for: query, cachePolicy: policy).establishments else { throw MissingDataError() }
                places += page.edges.map { PlaceSummary($0.node.fragments.place_establishment) }
                guard page.pageInfo.hasNextPage ?? false else {
                    return FeedPage(items: places, endCursor: nil, hasNextPage: false)
                }
                guard let next = page.pageInfo.endCursor, !next.isEmpty, cursors.insert(next).inserted else { throw PaginationError() }
                after = next
            }
        }
    }
    #endif
}
