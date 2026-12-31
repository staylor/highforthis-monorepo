import Apollo
import Foundation
import Observation
import os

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
    private var loadError: (any Error)?
    var isLoading: Bool { loads.isLoading }
    var error: (any Error)? { isLoading ? nil : loadError }
    private(set) var endCursor: String?
    private(set) var hasNextPage = false

    @ObservationIgnored private let loader: Loader
    private typealias Request = (cursor: String?, policy: CachePolicy.Query.SingleResponse)
    private var loads = PendingLoads<Request, [FeedPage<Item>]>()
    @ObservationIgnored private var failedRequest: Request?
    @ObservationIgnored private var visitedCursors: Set<String> = []
    /// Where the pages after the first come from: where the first did, so pages cached before a refresh don't follow it
    @ObservationIgnored private var pagePolicy: CachePolicy.Query.SingleResponse = .cacheFirst
    /// The freshness generation this feed has already started a refresh for, so shared screens don't refresh twice.
    @ObservationIgnored private var refreshedGeneration: Int?

    init(loader: @escaping Loader) {
        self.loader = loader
    }

    func load(_ filter: Filter, refresh: Bool = false, generation: Int? = nil) async {
        let needsGenerationRefresh: Bool
        if let generation {
            if refreshedGeneration == generation {
                needsGenerationRefresh = false
            } else {
                refreshedGeneration = generation
                needsGenerationRefresh = true
            }
        } else {
            needsGenerationRefresh = false
        }
        let forceRefresh = refresh || needsGenerationRefresh
        guard forceRefresh || self.filter != filter || (!hasLoaded && !isLoading) else { return }
        let changed = self.filter != filter
        if changed {
            self.filter = filter
            items = []
            hasLoaded = false
            endCursor = nil
            hasNextPage = false
            visitedCursors = []
            loadError = nil
            failedRequest = nil
            if generation == nil { refreshedGeneration = nil }
        }
        await fetch(after: nil, policy: forceRefresh ? .networkOnly : .cacheFirst, replacing: changed)
    }

    func loadMore() async {
        guard hasLoaded, hasNextPage, !isLoading, error == nil, let endCursor else { return }
        await fetch(after: endCursor, policy: pagePolicy)
    }

    func retry() async {
        guard !isLoading, let failedRequest else { return }
        await fetch(after: failedRequest.cursor, policy: failedRequest.policy)
    }

    private func fetch(after cursor: String?, policy: CachePolicy.Query.SingleResponse, replacing: Bool = false) async {
        guard let filter else { return }
        let id = loads.begin(replacing: replacing)
        let result: Result<[FeedPage<Item>], any Error>
        do {
            var pages = [try await loader(filter, cursor, policy)]
            // A refresh brings back as many pages as the list has, so that its reader keeps their place.
            while cursor == nil, policy == .networkOnly, pages.count <= visitedCursors.count,
                let page = pages.last, page.hasNextPage, let next = page.endCursor
            {
                pages.append(try await loader(filter, next, policy))
            }
            result = .success(pages)
        } catch {
            result = .failure(error)
        }
        guard let completed = loads.finish(id, request: (cursor, policy), result: result) else { return }
        var cursor = completed.request.cursor
        do {
            let pages = try completed.result.get()
            var visited = cursor == nil ? Set<String>() : visitedCursors
            var newItems = cursor == nil ? [] : items
            var ids = Set(newItems.map(\.id))
            for page in pages {
                if let cursor { visited.insert(cursor) }
                if page.hasNextPage {
                    guard let next = page.endCursor, !next.isEmpty, !visited.contains(next) else {
                        throw PaginationError()
                    }
                }
                newItems += page.items.filter { ids.insert($0.id).inserted }
                cursor = page.endCursor
            }
            items = newItems
            visitedCursors = visited
            endCursor = cursor
            hasNextPage = pages.last?.hasNextPage ?? false
            if let years = pages.first?.years { self.years = Array(Set(years)).sorted(by: >) }
            hasLoaded = true
            pagePolicy = completed.request.policy
            loadError = nil
            failedRequest = nil
        } catch {
            Logger.api.error("Load failed: \(error.localizedDescription, privacy: .public)")
            loadError = error
            failedRequest = completed.request
        }
    }
}

nonisolated struct PaginationError: ReaderError {
    var errorDescription: String? { String(inAppLanguage: "couldNotLoadNextPage") }
}
