import Apollo
import ApolloAPI
import ApolloTestSupport
import Foundation
import HighForThisAPI
import HighForThisAPITestMocks
import Testing

@testable import HighForThis

@Suite(.timeLimit(.minutes(1)))
struct SearchTests {
    private struct Failure: Error {}

    /// A search that found artists with these names, the first of this many posts, and a place and a video if it's to have
    /// them.
    private nonisolated static func results(
        artists: [String] = [], postCount: Int = 0, hasPlace: Bool = false, hasVideo: Bool = false, fuzzy: Bool = false
    ) async -> SearchQuery.Data.Search {
        await SearchQuery.Data.Search.from(
            Mock<SearchResults>(
                artists: Mock(
                    count: artists.count, edges: artists.map { Mock(node: Mock(id: $0, name: $0, slug: $0)) }, pageInfo: Mock()),
                establishments: Mock(
                    count: hasPlace ? 1 : 0,
                    edges: hasPlace
                        ? [
                            Mock(
                                node: Mock(
                                    description: "Get the square slice.", emoji: "🍕", id: "place", slug: "corner-pizza",
                                    title: "Corner Pizza", type: .case(.restaurant)))
                        ] : [],
                    pageInfo: Mock()),
                fuzzy: fuzzy,
                podcasts: Mock(count: 0, edges: [], pageInfo: Mock()),
                posts: Mock(
                    count: postCount,
                    edges: (0..<min(postCount, 1)).map { _ in Mock(node: Mock(id: "post", slug: "wilco", title: "Wilco")) },
                    pageInfo: Mock(endCursor: "0", hasNextPage: postCount > 1)),
                shows: Mock(count: 0, edges: [], pageInfo: Mock()),
                venues: Mock(count: 0, edges: [], pageInfo: Mock()),
                videos: Mock(
                    count: hasVideo ? 1 : 0,
                    edges: hasVideo ? [Mock(node: Mock(dataId: "v", id: "video", thumbnails: [], title: "Wilco"))] : [],
                    pageInfo: Mock())))
    }

    private static func matches(_ name: String, fuzzy: Bool = false) async -> SearchMatches {
        SearchMatches(await results(artists: [name], fuzzy: fuzzy))
    }

    private static func names(_ search: LiveSearch) -> [String]? {
        search.matches?.groups.flatMap(\.results).map(\.id)
    }

    // MARK: What it asks for

    @Test func `A search asks for a few of every kind the device has a screen for`() {
        let query = SearchQuery(preview: "wilco")
        #expect(query.query == "wilco")
        #expect([query.artists, query.venues, query.establishments, query.shows, query.posts, query.podcasts].allSatisfy { $0 == 4 })
        #if os(tvOS)
        #expect(query.videos == 0)
        #expect(!query.includeVideos)
        #else
        #expect(query.videos == 4)
        #expect(query.includeVideos)
        #endif
        #expect(query.after == .none)
    }

    @Test func `View All asks for a page of one kind and none of the others`() {
        let query = SearchQuery(SearchFilter(text: "wilco", kind: .shows), after: "cursor")
        #expect(query.shows == 20)
        #expect(query.includeVideos == SearchQuery(preview: "wilco").includeVideos)
        #expect([query.artists, query.venues, query.establishments, query.videos, query.posts, query.podcasts].allSatisfy { $0 == 0 })
        #expect(query.after == .some("cursor"))
    }

    // MARK: What it found

    @Test func `Only the kinds that found something are listed, in the website's order`() async {
        let matches = SearchMatches(await Self.results(artists: ["wilco"], postCount: 7))

        #expect(matches.groups.map(\.kind) == [.artists, .posts])
        #expect(matches.groups.map(\.count) == [1, 7])
        // Only the kind that has more than it showed links to the rest.
        #expect(matches.groups.map(\.hasMore) == [false, true])
    }

    @Test func `A place has all that its sheet says, which the search has no other request for`() async throws {
        let matches = SearchMatches(await Self.results(artists: ["wilco"], postCount: 1, hasPlace: true))

        #expect(matches.groups.map(\.kind) == [.artists, .places, .posts])
        guard case .place(let place) = try #require(matches.groups[1].results.first) else {
            Issue.record("Not a place")
            return
        }
        #expect(place.title == "Corner Pizza" && place.emoji == "🍕")
        #expect(place.description == "Get the square slice.")
    }

    @Test func `Videos are listed everywhere but on Apple TV, which can't open them`() async {
        let matches = SearchMatches(await Self.results(artists: ["wilco"], hasVideo: true))

        #if os(tvOS)
        #expect(matches.groups.map(\.kind) == [.artists])
        #else
        #expect(matches.groups.map(\.kind) == [.artists, .videos])
        #endif
    }

    @Test func `A page of one kind says where the next starts`() async {
        let page = await Self.results(postCount: 7).page(of: .posts)

        #expect(page.items.map(\.id) == ["post"])
        #expect(page.endCursor == "0")
        #expect(page.hasNextPage)
    }

    // MARK: Searching as the reader types

    @Test func `A letter typed during the pause cancels the search before it`() async {
        var asked: [String] = []
        let pause = Suspended<Void>()
        var pauses = 0
        let search = LiveSearch(
            loader: { text, _ in
                asked.append(text)
                return await Self.matches(text)
            },
            pause: {
                pauses += 1
                if pauses == 1 { try await pause.value() }
            })
        let first = Task { await search.type("w") }
        await pause.waitUntilStarted()
        // As `task(id:)` does when the text changes
        first.cancel()
        await search.type("wi")
        pause.finish(.failure(CancellationError()))
        await first.value

        #expect(asked == ["wi"])
        #expect(Self.names(search) == ["wi"])
        #expect(!search.isLoading)
        #expect(search.error == nil)
    }

    @Test func `A late answer to earlier letters is dropped`() async {
        let slow = Suspended<SearchMatches>()
        let search = LiveSearch(
            loader: { text, _ in text == "wil" ? try await slow.value() : await Self.matches(text) }, pause: {})
        let first = Task { await search.type("wil") }
        await slow.waitUntilStarted()
        await search.type("wilco")
        slow.finish(.success(await Self.matches("wil")))
        await first.value

        #expect(search.text == "wilco")
        #expect(Self.names(search) == ["wilco"])
    }

    @Test func `What it found stays up until the next answer`() async {
        let slow = Suspended<SearchMatches>()
        let search = LiveSearch(
            loader: { text, _ in text == "wilco" ? try await slow.value() : await Self.matches(text) }, pause: {})
        await search.type("wilc")
        let next = Task { await search.type("wilco") }
        await slow.waitUntilStarted()

        #expect(search.isLoading)
        #expect(search.text == "wilc")
        #expect(Self.names(search) == ["wilc"])
        slow.finish(.success(await Self.matches("wilco")))
        await next.value
        #expect(search.text == "wilco")
    }

    @Test func `Going back to what's on the screen drops the search that had started`() async {
        let slow = Suspended<SearchMatches>()
        var asked: [String] = []
        let search = LiveSearch(
            loader: { text, _ in
                asked.append(text)
                return text == "wilcox" ? try await slow.value() : await Self.matches(text)
            }, pause: {})
        await search.type("wilco")
        let mistyped = Task { await search.type("wilcox") }
        await slow.waitUntilStarted()
        await search.type("wilco ")
        #expect(!search.isLoading)
        slow.finish(.success(await Self.matches("wilcox")))
        await mistyped.value

        // The space at the end isn't part of what to search for, so it's still the first answer.
        #expect(asked == ["wilco", "wilcox"])
        #expect(Self.names(search) == ["wilco"])
    }

    @Test(arguments: ["", "   "])
    func `An empty box finds nothing and asks for nothing`(typed: String) async {
        var requests = 0
        let search = LiveSearch(
            loader: { text, _ in
                requests += 1
                return await Self.matches(text)
            }, pause: {})
        await search.type("wilco")
        await search.type(typed)
        await search.reload(typed)

        #expect(requests == 1)
        #expect(search.matches == nil)
        #expect(search.text.isEmpty)
    }

    @Test func `A failure replaces the results for other letters and can be retried`() async {
        var fails = false
        var policies: [CachePolicy.Query.SingleResponse] = []
        let search = LiveSearch(
            loader: { text, policy in
                policies.append(policy)
                if fails { throw Failure() }
                return await Self.matches(text)
            }, pause: {})
        await search.type("wilc")
        fails = true
        await search.type("wilco")
        #expect(search.matches == nil)
        #expect(search.error is Failure)

        fails = false
        await search.reload("wilco")
        #expect(search.error == nil)
        #expect(Self.names(search) == ["wilco"])
        #expect(policies == [.cacheFirst, .cacheFirst, .networkOnly])
    }

    @Test func `A failed refresh keeps the results it was refreshing`() async {
        var fails = false
        let search = LiveSearch(
            loader: { text, _ in
                if fails { throw Failure() }
                return await Self.matches(text)
            }, pause: {})
        await search.type("wilco")
        fails = true
        await search.reload("wilco")

        #expect(Self.names(search) == ["wilco"])
        #expect(search.error is Failure)
    }

    @Test func `A misspelling says its results are only the closest names`() async {
        let search = LiveSearch(loader: { _, _ in await Self.matches("wilco", fuzzy: true) }, pause: {})
        await search.type("wlico")
        #expect(search.matches?.isFuzzy == true)
        #expect(search.text == "wlico")
    }
}
