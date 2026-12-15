import Apollo
import Foundation
import HighForThisAPI
import Testing

@testable import HighForThis

struct APIClientTests {
    private var query: ShowsQuery {
        ShowsQuery(
            after: .none, artist: .none, attended: .none, first: 50, includeYears: true, latest: true, mostRecentYear: .none,
            venue: .none, year: .none)
    }

    @Test func `GraphQL errors are not cached as empty successes`() async throws {
        let client = UITestFixtures.client(scenario: "graphqlError")
        await #expect(throws: (any Error).self) { try await client.data(for: query) }
        let cached = try await client.fetch(query: query, cachePolicy: .cacheOnly)
        #expect(cached == nil)
    }

    @Test func `Valid responses can be read from the cache`() async throws {
        let client = UITestFixtures.client(scenario: "normal")
        let data = try await client.data(for: query)
        #expect(data.shows?.edges.count == 2)
        let cached = try await client.fetch(query: query, cachePolicy: .cacheOnly)
        #expect(cached?.data == data)
    }

    @Test func `The history asks for one year at a time, starting with the most recent`() {
        let history = ShowsQuery(ShowFilter(kind: .history), after: nil)
        #expect(history.attended == true)
        #expect(history.mostRecentYear == true)
        #expect(history.year == .none)
        #expect(history.first == 100)
        #expect(history.includeYears)

        let nextPage = ShowsQuery(ShowFilter(kind: .history), after: "100")
        #expect(nextPage.mostRecentYear == true)
        #expect(nextPage.after == "100")
        #expect(!nextPage.includeYears)

        // The years are the same for any year, so the menu keeps the ones it has, and refreshing reloads them.
        let chosen = ShowsQuery(ShowFilter(kind: .history, year: 2019), after: nil)
        #expect(chosen.mostRecentYear == .none)
        #expect(chosen.year == 2019)
        #expect(!chosen.includeYears)
        #expect(ShowsQuery(ShowFilter(kind: .history, year: 2019), after: nil, refresh: true).includeYears)
        #expect(ShowsQuery(ShowFilter(kind: .history, year: 2019), after: nil, needsYears: true).includeYears)

        // An artist's or a venue's shows come whole, from every year, until one is chosen.
        let artist = ShowsQuery(ShowFilter(kind: .history, artist: "sample-artist"), after: nil)
        #expect(artist.mostRecentYear == .none)
        #expect(artist.year == .none)
        #expect(artist.first == 50)
        #expect(artist.includeYears)

        let upcoming = ShowsQuery(ShowFilter(kind: .upcoming), after: nil)
        #expect(upcoming.latest == true)
        #expect(upcoming.mostRecentYear == .none)
        #expect(!upcoming.includeYears)
    }

    @Test func `The history lists the most recent year and keeps its years for the others`() async {
        let shows = Feeds.shows(client: UITestFixtures.client(scenario: "emptyYear"))
        await shows.load(ShowFilter(kind: .history))
        #expect(shows.years == [2025, 2019])
        #expect(shows.items.map(\.id).first == "show-2025-0")
        await shows.load(ShowFilter(kind: .history, year: 2019))
        #expect(shows.error == nil)
        #expect(shows.items.isEmpty)
        #expect(shows.years == [2025, 2019])
    }

    /// As a link to a year opens it.
    @Test func `The history opened on a year has the other years too`() async {
        let shows = Feeds.shows(client: UITestFixtures.client(scenario: "normal"))
        await shows.load(ShowFilter(kind: .history, year: 2019))
        #expect(shows.items.map(\.id).first == "show-2019-0")
        #expect(shows.years == [2025, 2019])
    }

    @Test func `The complication's query reads the next show and an empty schedule`() async throws {
        let query = NextShowQuery()
        let data = try await UITestFixtures.client().data(for: query)
        let shows = try #require(data.shows)
        #expect(shows.edges.count == 1)
        let show = try #require(shows.edges.first?.node)
        #expect(show.id == "show-2025-0")
        #expect(show.venue.name == "Sample Hall")
        #expect(show.schedule.localDate == "2025-11-05")

        let empty = try await UITestFixtures.client(scenario: "empty").data(for: query)
        #expect(empty.shows?.edges.isEmpty == true)
    }

    @Test func `A connection that is really empty is a success`() async {
        let feed = Feeds.shows(client: UITestFixtures.client(scenario: "empty"))
        await feed.load(ShowFilter(kind: .upcoming))
        #expect(feed.error == nil)
        #expect(feed.hasLoaded)
        #expect(feed.items.isEmpty)
    }

    @Test func `Post fixtures use the real response parser`() async throws {
        let client = UITestFixtures.client(scenario: "normal")
        let post = try await client.data(for: PostQuery(slug: "post-0")).post
        let blocks = PostBlock.blocks(in: post?.editorState)
        try #require(blocks.count == 7)
        let code = if case .code(let code) = blocks[4] { String(code.characters) } else { String?.none }
        #expect(code == "side A\nside B")
        let pressings = ListBlock(
            numbered: false, start: 1,
            items: [.init(text: AttributedString("Original pressing")), .init(text: AttributedString("Reissue"))])
        #expect(
            Array(blocks.suffix(2)) == [
                .list(
                    ListBlock(
                        numbered: true, start: 1,
                        items: [.init(text: AttributedString("The opening track")), .init(text: AttributedString("The encore"))])),
                .list(
                    ListBlock(
                        numbered: false, start: 1,
                        items: [
                            .init(text: AttributedString("Vinyl"), lists: [pressings]), .init(text: AttributedString("Tape")),
                        ])),
            ]
        )
    }

    @Test func `Every feed can page without the production API`() async {
        let client = UITestFixtures.client(scenario: "normal")
        let shows = Feeds.shows(client: client)
        await shows.load(ShowFilter(kind: .history))
        await shows.loadMore()
        await shows.loadMore()
        #expect(shows.items.count == 5)
        #expect(!shows.hasNextPage)
        let videos = Feeds.videos(client: client)
        await videos.load(VideoFilter())
        await videos.loadMore()
        #expect(videos.items.count == 4)
        let posts = Feeds.posts(client: client)
        await posts.load(.all)
        await posts.loadMore()
        #expect(posts.items.count == 4)
        let podcasts = Feeds.podcasts(client: client)
        await podcasts.load(.all)
        await podcasts.loadMore()
        #expect(podcasts.items.count == 4)
    }
}
