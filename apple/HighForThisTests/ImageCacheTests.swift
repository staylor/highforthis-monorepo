import Foundation
import Testing

@testable import HighForThis

struct ImageCacheTests {
    private nonisolated static let url = URL(string: "https://example.com/wilco/132x132bb.jpg")!

    /// A fetch that answers with each of `results` in turn, counting how many times it's called.
    private actor Fetches {
        private var results: [String?]
        private(set) var count = 0

        init(_ results: [String?]) {
            self.results = results
        }

        func next() -> String? {
            count += 1
            return results.isEmpty ? nil : results.removeFirst()
        }
    }

    @Test func `A URL is fetched once while it loads`() async {
        let held = Suspended<String?>()
        let cache = ImageCache<String> { _ in try? await held.value() }

        let first = Task { await cache.image(for: Self.url) }
        await held.waitUntilStarted()
        // The second asks while the first's fetch is held, as finishing it has to wait for the main actor.
        let second = Task { await cache.image(for: Self.url) }
        held.finish(.success("picture"))

        #expect(await first.value == "picture")
        #expect(await second.value == "picture")
        #expect(held.calls == 1)
        #expect(cache[Self.url] == "picture")
    }

    @Test func `A failed fetch is tried again and a fetched image kept`() async {
        let fetches = Fetches([nil, "picture"])
        let cache = ImageCache<String> { _ in await fetches.next() }

        #expect(await cache.image(for: Self.url) == nil)
        #expect(cache[Self.url] == nil)
        #expect(await cache.image(for: Self.url) == "picture")
        #expect(await cache.image(for: Self.url) == "picture")
        #expect(cache[Self.url] == "picture")
        #expect(await fetches.count == 2)
    }

    @Test func `Emptying the cache forgets its images`() async {
        let fetches = Fetches(["picture", "new picture"])
        let cache = ImageCache<String> { _ in await fetches.next() }
        _ = await cache.image(for: Self.url)

        cache.removeAll()

        #expect(cache[Self.url] == nil)
        #expect(await cache.image(for: Self.url) == "new picture")
    }

    @Test func `Emptying the cache forgets a fetch still running`() async {
        let held = Suspended<String?>()
        let cache = ImageCache<String> { _ in try? await held.value() }
        let pending = Task { await cache.image(for: Self.url) }
        await held.waitUntilStarted()

        cache.removeAll()
        held.finish(.success("picture"))

        #expect(await pending.value == nil)
        #expect(cache[Self.url] == nil)
    }
}
