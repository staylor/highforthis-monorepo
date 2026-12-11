import Apollo
import ApolloAPI
import Observation

@Observable
final class QueryState<Query: GraphQLQuery> where Query.ResponseFormat == SingleResponseFormat {
    typealias Loader = (Query, CachePolicy.Query.SingleResponse) async throws -> Query.Data

    private(set) var query: Query?
    private(set) var data: Query.Data?
    private(set) var error: (any Error)?
    private(set) var isLoading = false

    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var activeGenerations: [Int] = []
    @ObservationIgnored private let loader: Loader

    init(loader: @escaping Loader = { try await ApolloClient.highForThis.data(for: $0, cachePolicy: $1) }) {
        self.loader = loader
    }

    func load(_ query: Query, refresh: Bool = false) async {
        guard refresh || self.query != query || (data == nil && !isLoading) else { return }
        generation += 1
        let generation = generation
        let previousError = self.query == query ? error : nil
        if self.query != query {
            data = nil
            self.query = query
            activeGenerations = [generation]
        } else {
            activeGenerations.append(generation)
        }
        error = nil
        isLoading = true
        defer {
            isLoading = !activeGenerations.isEmpty
        }
        do {
            let data = try await loader(query, refresh ? .networkOnly : .cacheFirst)
            guard activeGenerations.last == generation else {
                activeGenerations.removeAll { $0 == generation }
                return
            }
            guard !Task.isCancelled else {
                activeGenerations.removeAll { $0 == generation }
                if activeGenerations.isEmpty { error = previousError }
                return
            }
            activeGenerations.removeAll()
            self.data = data
        } catch {
            guard activeGenerations.last == generation else {
                activeGenerations.removeAll { $0 == generation }
                return
            }
            guard !Task.isCancelled, !(error is CancellationError) else {
                activeGenerations.removeAll { $0 == generation }
                if activeGenerations.isEmpty { self.error = previousError }
                return
            }
            activeGenerations.removeAll()
            self.error = error
        }
    }
}
