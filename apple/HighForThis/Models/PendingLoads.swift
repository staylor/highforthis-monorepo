/// Tracks overlapping requests for the same content. A completed response waits while a newer
/// request is pending, so it can be used if that request is cancelled.
struct PendingLoads<Request, Value> {
    typealias Completion = (request: Request, result: Result<Value, any Error>)

    private var nextID = 0
    private var pending: [Int] = []
    private var completed: Completion?

    var isLoading: Bool { !pending.isEmpty }

    mutating func begin(replacing: Bool) -> Int {
        if replacing {
            pending.removeAll()
            completed = nil
        }
        nextID += 1
        pending.append(nextID)
        return nextID
    }

    mutating func finish(_ id: Int, request: Request, result: Result<Value, any Error>) -> Completion? {
        guard let index = pending.firstIndex(of: id) else { return nil }
        if Task.isCancelled || result.isCancellation {
            pending.remove(at: index)
        } else {
            completed = (request, result)
            pending.removeFirst(index + 1)
        }
        guard pending.isEmpty else { return nil }
        defer { completed = nil }
        return completed
    }
}

extension Result {
    fileprivate var isCancellation: Bool {
        if case .failure(let error) = self { return error is CancellationError }
        return false
    }
}
