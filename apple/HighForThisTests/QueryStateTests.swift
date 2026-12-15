import Apollo
import ApolloTestSupport
import HighForThisAPI
import HighForThisAPITestMocks
import Testing

@testable import HighForThis

@Suite(.timeLimit(.minutes(1)))
struct QueryStateTests {
    private struct Failure: Error {}

    private static func data(_ id: String) async -> ShowQuery.Data {
        await ShowQuery.Data.from(Mock<Query>(show: Mock<Show>(id: id)))
    }

    @Test func `A cancelled query cannot overwrite its replacement`() async {
        let old = Suspended<ShowQuery.Data>()
        let newData = await Self.data("new")
        let state = QueryState<ShowQuery> { query, _ in
            if query.id == "old" { return try await old.value() }
            return newData
        }
        let first = Task { await state.load(ShowQuery(id: "old")) }
        await old.waitUntilStarted()
        first.cancel()
        await state.load(ShowQuery(id: "new"))
        old.finish(.success(await Self.data("old")))
        await first.value

        #expect(state.data?.show?.id == "new")
        #expect(!state.isLoading)
        #expect(state.error == nil)
    }

    @Test func `Overlapping refreshes keep the newest response`() async {
        let old = Suspended<ShowQuery.Data>()
        let newData = await Self.data("new")
        var requests = 0
        let state = QueryState<ShowQuery> { _, _ in
            requests += 1
            if requests == 1 { return try await old.value() }
            return newData
        }
        let query = ShowQuery(id: "show")
        let first = Task { await state.load(query) }
        await old.waitUntilStarted()
        await state.load(query, refresh: true)
        old.finish(.success(await Self.data("old")))
        await first.value
        #expect(state.data?.show?.id == "new")
    }

    @Test func `Stale errors cannot erase newer data`() async {
        let old = Suspended<ShowQuery.Data>()
        let newData = await Self.data("new")
        let state = QueryState<ShowQuery> { query, _ in
            if query.id == "old" { return try await old.value() }
            return newData
        }
        let first = Task { await state.load(ShowQuery(id: "old")) }
        await old.waitUntilStarted()
        await state.load(ShowQuery(id: "new"))
        old.finish(.failure(Failure()))
        await first.value
        #expect(state.error == nil)
        #expect(state.data?.show?.id == "new")
    }

    @Test func `A failed refresh keeps the data and exposes the error`() async {
        let data = await Self.data("old")
        let state = QueryState<ShowQuery> { _, policy in
            if policy == .networkOnly { throw Failure() }
            return data
        }
        let query = ShowQuery(id: "show")
        await state.load(query)
        await state.load(query, refresh: true)
        #expect(state.data?.show?.id == "old")
        #expect(state.error is Failure)
        #expect(!state.isLoading)
    }

    @Test func `Returning to a loaded query does not fetch again`() async {
        let data = await Self.data("show")
        var requests = 0
        let state = QueryState<ShowQuery> { _, _ in
            requests += 1
            return data
        }
        let query = ShowQuery(id: "show")
        await state.load(query)
        await state.load(query)
        #expect(requests == 1)
    }

    @Test func `A cancelled refresh does not wedge an initial load or erase a previous error`() async {
        let initial = Suspended<ShowQuery.Data>()
        let refresh = Suspended<ShowQuery.Data>()
        let state = QueryState<ShowQuery> { _, policy in
            try await (policy == .networkOnly ? refresh : initial).value()
        }
        let query = ShowQuery(id: "show")
        let first = Task { await state.load(query) }
        await initial.waitUntilStarted()
        let second = Task { await state.load(query, refresh: true) }
        await refresh.waitUntilStarted()
        second.cancel()
        refresh.finish(.failure(CancellationError()))
        await second.value

        #expect(state.isLoading)
        initial.finish(.failure(Failure()))
        await first.value
        #expect(state.error is Failure)
        #expect(!state.isLoading)

        let retry = Task { await state.load(query, refresh: true) }
        await refresh.waitUntilStarted()
        retry.cancel()
        refresh.finish(.failure(CancellationError()))
        await retry.value
        #expect(state.error is Failure)
    }

    @Test func `A completed initial query survives a cancelled refresh`() async {
        let initial = Suspended<ShowQuery.Data>()
        let refresh = Suspended<ShowQuery.Data>()
        let state = QueryState<ShowQuery> { _, policy in
            try await (policy == .networkOnly ? refresh : initial).value()
        }
        let query = ShowQuery(id: "show")
        let first = Task { await state.load(query) }
        await initial.waitUntilStarted()
        let second = Task { await state.load(query, refresh: true) }
        await refresh.waitUntilStarted()
        initial.finish(.success(await Self.data("show")))
        await first.value
        #expect(state.data == nil)
        #expect(state.isLoading)

        second.cancel()
        refresh.finish(.failure(CancellationError()))
        await second.value
        #expect(state.data?.show?.id == "show")
        #expect(!state.isLoading)
    }
}
