import Foundation
import Testing

@testable import HighForThis

struct NextShowMemoryTests {
    private static let show = NextShowMemory.Show(id: "show-1", title: "Phish", venue: "Sphere", localDate: "2026-12-31")

    private static func instant(_ iso: String) throws -> Date { try Date(iso, strategy: .iso8601) }

    @Test func `A failed fetch keeps the last show found`() throws {
        var memory = NextShowMemory()
        memory.found(Self.show)
        memory.failed()

        #expect(memory.fallback(at: try Self.instant("2026-12-30T17:00:00Z")) == Self.show)
    }

    // The API's list of shows to come changes at midnight in New York
    @Test func `Keeps the show through its day in New York`() throws {
        var memory = NextShowMemory()
        memory.found(Self.show)

        // 11 PM on New Year's Eve in New York, already January 1 in UTC
        #expect(memory.fallback(at: try Self.instant("2027-01-01T04:00:00Z")) == Self.show)
        // Midnight in New York
        #expect(memory.fallback(at: try Self.instant("2027-01-01T05:00:00Z")) == nil)
    }

    @Test func `A fetch that finds no show forgets the last one`() throws {
        var memory = NextShowMemory()
        memory.found(Self.show)
        memory.found(nil)
        memory.failed()

        #expect(memory.fallback(at: try Self.instant("2026-12-30T17:00:00Z")) == nil)
    }

    @Test func `Asks less often while fetches keep failing`() {
        var memory = NextShowMemory()
        var delays: [TimeInterval] = []
        for _ in 1...4 {
            memory.failed()
            delays.append(NextShowMemory.retryDelay(afterFailures: memory.failures))
        }
        let minutes: [TimeInterval] = [15, 30, 60, 60]
        #expect(delays == minutes.map { $0 * 60 })

        memory.found(Self.show)
        #expect(memory.failures == 0)
    }

    @Test func `Keeps what it found between runs`() throws {
        let suite = "NextShowMemoryTests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        #expect(NextShowMemory.load(from: defaults) == NextShowMemory())

        var memory = NextShowMemory()
        memory.found(Self.show)
        memory.failed()
        memory.save(to: defaults)

        #expect(NextShowMemory.load(from: defaults) == memory)
    }

    @Test func `Starts afresh from what it cannot read`() throws {
        let suite = "NextShowMemoryTests.\(UUID().uuidString)"
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set(Data("not JSON".utf8), forKey: "nextShowMemory")

        #expect(NextShowMemory.load(from: defaults) == NextShowMemory())
    }

    @Test func `The watch's show links round trip and reject other URLs`() throws {
        let showLink = WatchShowLink(id: "show-1", title: "Phish")
        #expect(WatchShowLink(url: showLink.url) == showLink)

        let listLink = WatchShowLink()
        #expect(WatchShowLink(url: listLink.url) == listLink)

        #expect(WatchShowLink(url: try #require(URL(string: "https://highforthis.com/shows"))) == nil)
        #expect(WatchShowLink(url: try #require(URL(string: "highforthis://shows/extra?id=1"))) == nil)
    }
}
