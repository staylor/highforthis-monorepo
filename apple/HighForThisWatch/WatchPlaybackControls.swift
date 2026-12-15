import SwiftUI

struct PlaybackControls: View {
    let episode: PodcastPlayer.Episode
    @Environment(PodcastPlayer.self) private var player

    var body: some View {
        VStack(spacing: 6) {
            Button(player.isPlaying(episode) ? .pause : .play, systemImage: player.isPlaying(episode) ? "pause.fill" : "play.fill") {
                player.toggle(episode)
            }
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("episode-play-pause")

            if player.episode?.id == episode.id {
                if player.isPreparing { ProgressView(.preparingPlayback) }
                if player.error != nil {
                    Label(.playbackUnavailable, systemImage: "exclamationmark.triangle")
                        .accessibilityIdentifier("playback-error")
                }
                if player.duration > 0 {
                    PlaybackPosition()
                    HStack {
                        Button(.skipBackward, systemImage: "gobackward.15") { player.skip(by: -15) }
                        Button(.skipForward, systemImage: "goforward.15") { player.skip(by: 15) }
                    }
                    .labelStyle(.iconOnly)
                }
            }
        }
    }
}

/// How far into the episode the player is. It's a view of its own because the time changes every second while an episode
/// plays: read by the controls, it would redraw their buttons every second too.
private struct PlaybackPosition: View {
    @Environment(PodcastPlayer.self) private var player

    var body: some View {
        VStack(spacing: 6) {
            ProgressView(value: min(player.elapsed, player.duration), total: player.duration)
                .accessibilityLabel(.playbackPosition)
                .accessibilityValue(Duration.seconds(player.elapsed).formatted(.time(pattern: .minuteSecond)))
            Text(Duration.seconds(player.elapsed), format: .time(pattern: .minuteSecond))
                .font(.caption.monospacedDigit())
                .accessibilityHidden(true)
        }
    }
}

struct NowPlayingView: View {
    @Environment(PodcastPlayer.self) private var player
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView {
            if let episode = player.episode {
                VStack {
                    Text(episode.title).font(.headline)
                    PlaybackControls(episode: episode)
                    Button(.stopPlayback, role: .destructive) {
                        player.stop()
                        dismiss()
                    }
                    .accessibilityIdentifier("stop-playback")
                }
            }
        }
        .navigationTitle(.nowPlaying)
    }
}
