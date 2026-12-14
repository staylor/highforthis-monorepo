import Apollo
import ApolloAPI
import Foundation
import Observation
import os

@Observable
final class QueryState<Query: GraphQLQuery> where Query.ResponseFormat == SingleResponseFormat {
    typealias Loader = (Query, CachePolicy.Query.SingleResponse) async throws -> Query.Data

    private(set) var query: Query?
    private(set) var data: Query.Data?
    private var loadError: (any Error)?
    private var loads = PendingLoads<Void, Query.Data>()
    var isLoading: Bool { loads.isLoading }
    var error: (any Error)? { isLoading ? nil : loadError }

    @ObservationIgnored private let loader: Loader

    init(loader: @escaping Loader = { try await ApolloClient.highForThis.data(for: $0, cachePolicy: $1) }) {
        self.loader = loader
    }

    func load(_ query: Query, refresh: Bool = false) async {
        guard refresh || self.query != query || (data == nil && !isLoading) else { return }
        let changed = self.query != query
        if changed {
            data = nil
            loadError = nil
            self.query = query
        }
        let id = loads.begin(replacing: changed)
        let result: Result<Query.Data, any Error>
        do {
            result = .success(try await loader(query, refresh ? .networkOnly : .cacheFirst))
        } catch {
            result = .failure(error)
        }
        guard let completed = loads.finish(id, request: (), result: result) else { return }
        switch completed.result {
        case .success(let data):
            self.data = data
            loadError = nil
        case .failure(let error):
            Logger.api.error("Load failed: \(error.localizedDescription, privacy: .public)")
            loadError = error
        }
    }
}
