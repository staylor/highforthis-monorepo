import Apollo
import Foundation
import Testing

@testable import HighForThis

@Suite(.timeLimit(.minutes(1)))
struct CursorFeedTests {
    private nonisolated struct Item: FeedItem, Equatable {
        let id: String
    }

    private struct Request: Equatable {
        let filter: Int
        let cursor: String?
        let policy: CachePolicy.Query.SingleResponse
    }

    private struct Failure: Error {}
    private typealias Feed = CursorFeed<Int, Item>

    private static func page(_ ids: [String], next: String? = nil, years: [Int]? = nil) -> FeedPage<Item> {
        FeedPage(items: ids.map(Item.init), endCursor: next, hasNextPage: next != nil, years: years)
    }

    @Test func `Pages are deduplicated within and across responses`() async {
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            return cursor == nil ? Self.page(["a", "a", "b"], next: "page2") : Self.page(["b", "c", "c"])
        }
        await feed.load(2025)
        await feed.loadMore()
        await feed.loadMore()
        await feed.load(2025)

        #expect(feed.items.map(\.id) == ["a", "b", "c"])
        #expect(requests.count == 2)
        #expect(!feed.hasNextPage)
    }

    @Test func `Pages after a refresh come from the server too`() async {
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            return cursor == nil ? Self.page(["a"], next: "page2") : Self.page(["b"])
        }
        await feed.load(2025)
        await feed.load(2025, refresh: true)
        await feed.loadMore()

        #expect(requests.map(\.policy) == [.cacheFirst, .networkOnly, .networkOnly])
        #expect(feed.items.map(\.id) == ["a", "b"])
    }

    @Test func `A refresh brings back the pages the list had, and no more`() async {
        var server = ["a", "b", "c"]
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            let index = cursor.flatMap(Int.init) ?? 0
            return Self.page([server[index]], next: index + 1 < server.count ? String(index + 1) : nil)
        }
        await feed.load(2025)
        await feed.loadMore()
        server[0] = "new"
        await feed.load(2025, refresh: true)

        #expect(feed.items.map(\.id) == ["new", "b"])
        #expect(requests.map(\.policy) == [.cacheFirst, .cacheFirst, .networkOnly, .networkOnly])
        await feed.loadMore()
        #expect(feed.items.map(\.id) == ["new", "b", "c"])

        // One page is all there is now.
        server = ["new"]
        await feed.load(2025, refresh: true)
        #expect(feed.items.map(\.id) == ["new"])
        #expect(!feed.hasNextPage)
        #expect(requests.count == 6)
    }

    @Test func `A refresh that fails on a later page keeps the rows, and Retry starts it again`() async {
        var requests = 0
        let feed = Feed { _, cursor, _ in
            requests += 1
            if requests == 4 { throw Failure() }
            let age = requests < 4 ? "old" : "new"
            return cursor == nil ? Self.page(["\(age) a"], next: "page2") : Self.page(["\(age) b"])
        }
        await feed.load(2025)
        await feed.loadMore()
        await feed.load(2025, refresh: true)
        #expect(feed.items.map(\.id) == ["old a", "old b"])
        #expect(feed.error is Failure)
        await feed.retry()

        #expect(feed.items.map(\.id) == ["new a", "new b"])
        #expect(feed.error == nil)
    }

    @Test func `Changing filters during a refresh leaves its other pages behind`() async {
        let refresh = Suspended<FeedPage<Item>>()
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            if filter == 2025, policy == .networkOnly { return try await refresh.value() }
            return cursor == nil ? Self.page(["\(filter) a"], next: "page2") : Self.page(["\(filter) b"])
        }
        await feed.load(2025)
        await feed.loadMore()
        let refreshing = Task { await feed.load(2025, refresh: true) }
        await refresh.waitUntilStarted()
        await feed.load(2019)
        refresh.finish(.success(Self.page(["late"], next: "page2")))
        await refreshing.value
        #expect(feed.items.map(\.id) == ["2019 a"])
        #expect(requests.count == 4)

        // The new filter's list has one page, however many the last one's had.
        await feed.load(2019, refresh: true)
        #expect(feed.items.map(\.id) == ["2019 a"])
        #expect(requests.count == 5)
    }

    @Test func `Changing filters discards late results`() async {
        let old = Suspended<FeedPage<Item>>()
        let feed = Feed { filter, _, _ in
            if filter == 2025 { return try await old.value() }
            return Self.page(["new"])
        }
        let first = Task { await feed.load(2025) }
        await old.waitUntilStarted()
        await feed.load(2019)
        old.finish(.success(Self.page(["old"])))
        await first.value

        #expect(feed.filter == 2019)
        #expect(feed.items.map(\.id) == ["new"])
        #expect(!feed.isLoading)
    }

    @Test func `Changing filters discards late failures`() async {
        let old = Suspended<FeedPage<Item>>()
        let feed = Feed { filter, _, _ in
            if filter == 2025 { return try await old.value() }
            return Self.page(["new"])
        }
        let first = Task { await feed.load(2025) }
        await old.waitUntilStarted()
        await feed.load(2019)
        old.finish(.failure(Failure()))
        await first.value

        #expect(feed.error == nil)
        #expect(feed.items.map(\.id) == ["new"])
    }

    @Test func `Cancellation discards even a success that ignored it`() async {
        let request = Suspended<FeedPage<Item>>()
        let feed = Feed { _, _, _ in try await request.value() }
        let task = Task { await feed.load(2025) }
        await request.waitUntilStarted()
        task.cancel()
        request.finish(.success(Self.page(["cancelled"])))
        await task.value

        #expect(feed.items.isEmpty)
        #expect(!feed.hasLoaded)
        #expect(!feed.isLoading)
        #expect(feed.error == nil)
    }

    @Test func `Retry repeats a failed refresh, not the next page`() async {
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            if requests.count == 2 { throw Failure() }
            return Self.page([requests.count == 1 ? "old" : "new"])
        }
        await feed.load(2019)
        await feed.load(2019, refresh: true)
        #expect(feed.items.map(\.id) == ["old"])
        #expect(feed.error is Failure)
        await feed.retry()

        #expect(feed.items.map(\.id) == ["new"])
        #expect(requests.last == Request(filter: 2019, cursor: nil, policy: .networkOnly))
        #expect(feed.error == nil)
    }

    @Test func `Retry repeats the failed page without dropping existing rows`() async {
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            if requests.count == 2 { throw Failure() }
            return cursor == nil ? Self.page(["first"], next: "next") : Self.page(["second"])
        }
        await feed.load(2025)
        await feed.loadMore()
        #expect(feed.items.map(\.id) == ["first"])
        await feed.retry()

        #expect(feed.items.map(\.id) == ["first", "second"])
        #expect(requests.last?.cursor == "next")
    }

    @Test func `Concurrent page requests are coalesced`() async {
        let next = Suspended<FeedPage<Item>>()
        var requests = 0
        let feed = Feed { _, cursor, _ in
            requests += 1
            if cursor == nil { return Self.page(["first"], next: "next") }
            return try await next.value()
        }
        await feed.load(2025)
        let loading = Task { await feed.loadMore() }
        await next.waitUntilStarted()
        await feed.loadMore()
        #expect(requests == 2)
        next.finish(.success(Self.page(["second"])))
        await loading.value
    }

    @Test func `A repeated cursor fails instead of looping`() async {
        let feed = Feed { _, _, _ in Self.page(["first"], next: "same") }
        await feed.load(2025)
        await feed.loadMore()

        #expect(feed.error is PaginationError)
        #expect(feed.items.map(\.id) == ["first"])
    }

    @Test func `A missing next cursor is not treated as the end`() async {
        let feed = Feed { _, _, _ in FeedPage(items: [Item(id: "a")], endCursor: nil, hasNextPage: true) }
        await feed.load(2025)
        #expect(feed.error is PaginationError)
        #expect(!feed.hasLoaded)
    }

    @Test func `A refresh can empty the list and the years`() async {
        var requests = 0
        let feed = Feed { _, _, _ in
            requests += 1
            return requests == 1 ? Self.page(["old"], years: [2019, 2025, 2019]) : Self.page([], years: [])
        }
        await feed.load(2025)
        #expect(feed.years == [2025, 2019])
        await feed.load(2025, refresh: true)
        #expect(feed.items.isEmpty)
        #expect(feed.years.isEmpty)
        #expect(feed.hasLoaded)
    }

    @Test func `A cancelled refresh or retry does not wedge the feed`() async {
        let initial = Suspended<FeedPage<Item>>()
        let refresh = Suspended<FeedPage<Item>>()
        var succeed = false
        let feed = Feed { _, _, policy in
            if succeed { return Self.page(["recovered"]) }
            return try await (policy == .networkOnly ? refresh : initial).value()
        }
        let first = Task { await feed.load(2025) }
        await initial.waitUntilStarted()
        let second = Task { await feed.load(2025, refresh: true) }
        await refresh.waitUntilStarted()
        second.cancel()
        refresh.finish(.failure(CancellationError()))
        await second.value

        #expect(feed.isLoading)
        initial.finish(.failure(Failure()))
        await first.value
        #expect(feed.error is Failure)

        let cancelledRetry = Task { await feed.retry() }
        await initial.waitUntilStarted()
        cancelledRetry.cancel()
        initial.finish(.failure(CancellationError()))
        await cancelledRetry.value
        #expect(feed.error is Failure)

        succeed = true
        await feed.retry()
        #expect(feed.items.map(\.id) == ["recovered"])
        #expect(feed.error == nil)
    }

    @Test func `A completed first page survives a cancelled refresh`() async {
        let initial = Suspended<FeedPage<Item>>()
        let refresh = Suspended<FeedPage<Item>>()
        var pagePolicy: CachePolicy.Query.SingleResponse?
        let feed = Feed { _, cursor, policy in
            if cursor != nil {
                pagePolicy = policy
                return Self.page(["b"])
            }
            return try await (policy == .networkOnly ? refresh : initial).value()
        }
        let first = Task { await feed.load(2025) }
        await initial.waitUntilStarted()
        let second = Task { await feed.load(2025, refresh: true) }
        await refresh.waitUntilStarted()
        initial.finish(.success(Self.page(["a"], next: "next")))
        await first.value
        #expect(feed.items.isEmpty)
        #expect(feed.isLoading)

        second.cancel()
        refresh.finish(.failure(CancellationError()))
        await second.value
        #expect(feed.hasLoaded)
        #expect(!feed.isLoading)
        await feed.loadMore()
        #expect(feed.items.map(\.id) == ["a", "b"])
        #expect(pagePolicy == .cacheFirst)
    }

    @Test func `A shared generation refresh only loads once`() async {
        var requests: [Request] = []
        let feed = Feed { filter, cursor, policy in
            requests.append(Request(filter: filter, cursor: cursor, policy: policy))
            return Self.page(["a"])
        }
        await feed.load(2025)
        async let first: Void = feed.load(2025, generation: 1)
        async let second: Void = feed.load(2025, generation: 1)
        _ = await (first, second)

        #expect(requests.map(\.policy) == [.cacheFirst, .networkOnly])

        await feed.load(2025, generation: 2)
        #expect(requests.map(\.policy) == [.cacheFirst, .networkOnly, .networkOnly])
    }

    @Test func `A shared feed first uses the cache and catches up when it reappears after a generation change`() async {
        var policies: [CachePolicy.Query.SingleResponse] = []
        let feed = Feed { _, _, policy in
            policies.append(policy)
            return Self.page(["\(policies.count)"])
        }
        await feed.load(2025, generation: 3)
        await feed.load(2025, generation: 3)
        #expect(policies == [.cacheFirst])

        await feed.load(2025, generation: 5)
        await feed.load(2025, generation: 5)
        #expect(policies == [.cacheFirst, .networkOnly])
        #expect(feed.items.map(\.id) == ["2"])
    }
}
