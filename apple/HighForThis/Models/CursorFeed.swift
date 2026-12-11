import Apollo
import Foundation
import Observation

nonisolated protocol FeedItem: Sendable {
    var id: String { get }
}

nonisolated struct FeedPage<Item: Sendable>: Sendable {
    var items: [Item]
    var endCursor: String?
    var hasNextPage: Bool
    var years: [Int]? = nil
}

@Observable
final class CursorFeed<Filter: Equatable, Item: FeedItem> {
    typealias Loader = (Filter, String?, CachePolicy.Query.SingleResponse) async throws -> FeedPage<Item>

    private(set) var filter: Filter?
    private(set) var items: [Item] = []
    private(set) var years: [Int] = []
    private(set) var hasLoaded = false
    private(set) var isLoading = false
    private(set) var error: (any Error)?
    private(set) var endCursor: String?
    private(set) var hasNextPage = false

    @ObservationIgnored private let loader: Loader
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var activeGenerations: [Int] = []
    @ObservationIgnored private var failedRequest: (cursor: String?, policy: CachePolicy.Query.SingleResponse)?
    @ObservationIgnored private var visitedCursors: Set<String> = []
    /// Where the pages after the first come from: where the first did, so pages cached before a refresh don't follow it
    @ObservationIgnored private var pagePolicy: CachePolicy.Query.SingleResponse = .cacheFirst

    init(loader: @escaping Loader) {
        self.loader = loader
    }

    func load(_ filter: Filter, refresh: Bool = false) async {
        guard refresh || self.filter != filter || (!hasLoaded && !isLoading) else { return }
        let changed = self.filter != filter
        if changed {
            self.filter = filter
            items = []
            hasLoaded = false
            endCursor = nil
            hasNextPage = false
            activeGenerations.removeAll()
            error = nil
            failedRequest = nil
        }
        pagePolicy = refresh ? .networkOnly : .cacheFirst
        await fetch(after: nil, policy: pagePolicy, resetGenerations: changed)
    }

    func loadMore() async {
        guard hasLoaded, hasNextPage, !isLoading, error == nil, let endCursor else { return }
        await fetch(after: endCursor, policy: pagePolicy)
    }

    func retry() async {
        guard !isLoading, let failedRequest else { return }
        await fetch(after: failedRequest.cursor, policy: failedRequest.policy)
    }

    private func fetch(after cursor: String?, policy: CachePolicy.Query.SingleResponse, resetGenerations: Bool = false) async {
        guard let filter else { return }
        generation += 1
        let generation = generation
        let previousError = resetGenerations ? nil : error
        let previousFailedRequest = resetGenerations ? nil : failedRequest
        if resetGenerations {
            activeGenerations = [generation]
        } else {
            activeGenerations.append(generation)
        }
        isLoading = true
        error = nil
        failedRequest = nil
        defer {
            isLoading = !activeGenerations.isEmpty
        }
        do {
            let page = try await loader(filter, cursor, policy)
            guard activeGenerations.last == generation else {
                activeGenerations.removeAll { $0 == generation }
                return
            }
            guard !Task.isCancelled else {
                activeGenerations.removeAll { $0 == generation }
                if activeGenerations.isEmpty {
                    error = previousError
                    failedRequest = previousFailedRequest
                }
                return
            }
            var visited = cursor == nil ? Set<String>() : visitedCursors
            if let cursor { visited.insert(cursor) }
            if page.hasNextPage {
                guard let next = page.endCursor, !next.isEmpty, !visited.contains(next) else {
                    throw PaginationError()
                }
            }
            activeGenerations.removeAll()
            var ids = Set(cursor == nil ? [] : items.map(\.id))
            let newItems = page.items.filter { ids.insert($0.id).inserted }
            items = cursor == nil ? newItems : items + newItems
            visitedCursors = visited
            endCursor = page.endCursor
            hasNextPage = page.hasNextPage
            if let years = page.years { self.years = Array(Set(years)).sorted(by: >) }
            hasLoaded = true
            failedRequest = nil
        } catch {
            guard activeGenerations.last == generation else {
                activeGenerations.removeAll { $0 == generation }
                return
            }
            guard !Task.isCancelled, !(error is CancellationError) else {
                activeGenerations.removeAll { $0 == generation }
                if activeGenerations.isEmpty {
                    self.error = previousError
                    self.failedRequest = previousFailedRequest
                }
                return
            }
            activeGenerations.removeAll()
            self.error = error
            failedRequest = (cursor, policy)
        }
    }
}

nonisolated struct PaginationError: LocalizedError {
    var errorDescription: String? { String(localized: "couldNotLoadNextPage") }
}
