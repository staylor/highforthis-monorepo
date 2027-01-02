import SwiftUI

struct PlaybackControls: View {
    let episode: PodcastPlayer.Episode
    @Environment(PodcastPlayer.self) private var player
    #if !os(tvOS) && !os(macOS)
    @Environment(\.colorScheme) private var colorScheme
    #endif

    private var isCurrent: Bool { player.episode?.id == episode.id }

    var body: some View {
        VStack(spacing: 16) {
            if isCurrent, player.duration > 0 {
                PlaybackPosition()
            }
            #if os(macOS)
            buttons
                .buttonStyle(RoundButtonStyle())
            #else
            GlassEffectContainer(spacing: 16) {
                buttons
                    .labelStyle(.iconOnly)
                    .font(.app(.title2))
                    .controlSize(.large)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
            }
            #endif
            if isCurrent, player.isPreparing {
                ProgressView(.preparingPlayback)
            }
            if isCurrent, player.error != nil {
                Label(.playbackUnavailable, systemImage: "exclamationmark.triangle")
                    .font(.app(.callout))
                    .foregroundStyle(.secondaryText)
                    .multilineTextAlignment(.center)
                    .accessibilityIdentifier("playback-error")
            }
        }
    }

    private var buttons: some View {
        HStack(spacing: 20) {
            Button(.skipBackward, systemImage: "gobackward.15") { player.skip(by: -15) }
                .disabled(!isCurrent || player.duration == 0)
            Button(player.isPlaying(episode) ? .pause : .play, systemImage: player.isPlaying(episode) ? "pause.fill" : "play.fill") {
                player.toggle(episode)
            }
            #if os(macOS)
            .buttonStyle(RoundButtonStyle(isProminent: true))
            #else
            .buttonStyle(.glassProminent)
            #endif
            #if !os(tvOS) && !os(macOS)
            // The accent tint needs a dark symbol in dark mode. On tvOS, the focus effect sets the colors.
            .foregroundStyle(colorScheme == .dark ? .black : .white)
            #endif
            .accessibilityIdentifier("episode-play-pause")
            Button(.skipForward, systemImage: "goforward.15") { player.skip(by: 15) }
                .disabled(!isCurrent || player.duration == 0)
        }
    }
}

/// How far into the episode the player is, and how long the episode is. It's a view of its own because the time changes
/// every second while an episode plays: read by the controls, it would redraw their buttons and glass every second too.
private struct PlaybackPosition: View {
    @Environment(PodcastPlayer.self) private var player

    var body: some View {
        VStack(spacing: 4) {
            position
                .accessibilityValue(Duration.seconds(player.sliderPosition).formatted(.time(pattern: .minuteSecond)))
            HStack {
                Text(Duration.seconds(player.sliderPosition), format: .time(pattern: .minuteSecond))
                Spacer()
                Text(Duration.seconds(player.duration), format: .time(pattern: .minuteSecond))
            }
            .font(.app(.caption).monospacedDigit())
            .foregroundStyle(.secondaryText)
            .accessibilityHidden(true)
        }
    }

    /// tvOS has no slider; the remote moves through the episode with the skip buttons.
    @ViewBuilder private var position: some View {
        #if os(tvOS)
        ProgressView(value: player.sliderPosition, total: player.duration)
            .accessibilityLabel(.playbackPosition)
        #else
        @Bindable var player = player
        Slider(value: $player.sliderPosition, in: 0...player.duration) {
            Text(.playbackPosition)
        }
        #if os(macOS)
        // A Mac sets it beside the slider. It's still the slider's name to VoiceOver.
        .labelsHidden()
        #endif
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: player.skip(by: 15)
            case .decrement: player.skip(by: -15)
            @unknown default: break
            }
        }
        #endif
    }
}

struct PlayerAccessory: View {
    @Environment(PodcastPlayer.self) private var player
    let openPlayer: () -> Void

    var body: some View {
        if let episode = player.episode {
            HStack(spacing: 12) {
                Button(action: openPlayer) {
                    HStack(spacing: 10) {
                        Image(systemName: player.error == nil ? "waveform" : "exclamationmark.triangle")
                            .foregroundStyle(.tint)
                        Text(episode.title).font(.app(.subheadline).weight(.medium)).lineLimit(1)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .frame(minHeight: 44)
                    .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityHint(.openPlayer)
                .accessibilityIdentifier("open-player")
                Button {
                    player.togglePlayback()
                } label: {
                    Label(player.isPlaying ? .pause : .play, systemImage: player.isPlaying ? "pause.fill" : "play.fill")
                        .labelStyle(.iconOnly)
                        .font(.app(.title3))
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("player-play-pause")
            }
            .padding(.horizontal)
        }
    }
}

struct NowPlayingView: View {
    @Environment(PodcastPlayer.self) private var player
    @Environment(\.dismiss) private var dismiss
    #if os(macOS)
    @State private var contentHeight: CGFloat = 420
    #endif

    var body: some View {
        #if os(tvOS)
        // On tvOS this is a tab, so it has no Done button.
        content
            .frame(maxHeight: .infinity)
        #elseif os(macOS)
        // As tall as what's in it, up to a height it scrolls at
        ScrollView {
            content
                .onGeometryChange(for: CGFloat.self) {
                    $0.size.height
                } action: {
                    contentHeight = $0
                }
        }
        .scrollBounceBehavior(.basedOnSize)
        .font(.app(.body))
        .frame(width: 400, height: min(contentHeight, 480))
        .background(PageColor())
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(.done) { dismiss() }
            }
        }
        #else
        NavigationStack {
            ScrollView { content }
                .navigationTitle(inAppLanguage: .nowPlaying)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(.done) { dismiss() }
                    }
                }
        }
        #endif
    }

    @ViewBuilder private var content: some View {
        if let episode = player.episode {
            VStack(spacing: 24) {
                Image(systemName: "waveform")
                    #if os(macOS)
                .font(.system(size: 52, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 132, height: 132)
                .background(Color.sitePink.gradient, in: .rect(cornerRadius: 28))
                .shadow(color: .sitePink.opacity(0.35), radius: 16, y: 8)
                    #else
                .font(.app(.largeTitle))
                .foregroundStyle(.tint)
                    #endif
                    .accessibilityHidden(true)
                VStack(spacing: 4) {
                    #if os(macOS)
                    Text(.nowPlaying)
                        .eyebrowStyle()
                    #endif
                    Text(episode.title).font(.app(.title2).bold()).multilineTextAlignment(.center)
                }
                PlaybackControls(episode: episode)
                Button(.stopPlayback, role: .destructive) {
                    player.stop()
                    dismiss()
                }
                #if os(macOS)
                .buttonStyle(PillButtonStyle())
                #endif
                .accessibilityIdentifier("stop-playback")
            }
            .frame(maxWidth: .readable(480))
            .padding(24)
            .frame(maxWidth: .infinity)
        }
    }
}
