import AVFoundation
import Foundation
import Testing

@testable import HighForThis

@Suite(.timeLimit(.minutes(1)))
struct PodcastPlayerTests {
    private struct Failure: Error {}
    private var episode: PodcastPlayer.Episode {
        PodcastPlayer.Episode(id: "episode", title: "Episode", url: UITestFixtures.audioURL)
    }

    @Test func `Pausing while activating does not start playback later`() async {
        let activation = Suspended<Void>()
        let player = PodcastPlayer { active, _ in
            if active { try await activation.value() }
        }
        player.toggle(episode)
        await activation.waitUntilStarted()
        #expect(player.isPreparing)
        #expect(player.isPlaying)
        player.pause()
        activation.finish(.success(()))
        for _ in 0..<20 { await Task.yield() }

        #expect(!player.isPlaying)
        #expect(!player.isPreparing)
        #expect(player.error == nil)
        player.stop()
    }

    @Test func `Stopping while activating clears the episode`() async {
        let activation = Suspended<Void>()
        let player = PodcastPlayer { active, _ in
            if active { try await activation.value() }
        }
        player.toggle(episode)
        await activation.waitUntilStarted()
        player.stop()
        activation.finish(.success(()))
        for _ in 0..<20 { await Task.yield() }

        #expect(player.episode == nil)
        #expect(!player.isPlaying)
        #expect(player.elapsed == 0)
    }

    @Test func `A failed activation is visible and can be retried`() async {
        let failed = Suspended<Void>()
        let player = PodcastPlayer { active, _ in
            if active { try await failed.value() }
        }
        player.toggle(episode)
        await failed.waitUntilStarted()
        failed.finish(.failure(Failure()))
        while player.isPreparing { await Task.yield() }

        #expect(player.error is Failure)
        #expect(!player.isPlaying)
        #expect(player.episode?.id == episode.id)
        player.stop()
        #expect(player.error == nil)
    }

    @Test func `Playing again while preparing does not activate twice`() async {
        let activation = Suspended<Void>()
        var attempts = 0
        let player = PodcastPlayer { active, _ in
            if active {
                attempts += 1
                try await activation.value()
            }
        }
        player.toggle(episode)
        await activation.waitUntilStarted()
        player.play()
        #expect(attempts == 1)
        player.stop()
        activation.finish(.success(()))
    }

    @Test func `Playing the episode that is playing keeps it playing`() async {
        let activation = Suspended<Void>()
        var attempts = 0
        let player = PodcastPlayer { active, _ in
            if active {
                attempts += 1
                try await activation.value()
            }
        }
        player.play(episode)
        await activation.waitUntilStarted()
        player.play(episode)
        #expect(attempts == 1)
        #expect(player.isPlaying)
        #expect(player.episode?.id == episode.id)
        player.stop()
        activation.finish(.success(()))
    }
}
