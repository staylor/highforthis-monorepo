import AVFoundation
import MediaPlayer
import Observation
import os

@Observable
final class PodcastPlayer {
    nonisolated struct Episode: Equatable, Identifiable {
        let id: String
        let title: String
        let url: URL
    }

    typealias SessionControl = (_ active: Bool, _ revision: Int) async throws -> Void

    /// The app's player, shared by its windows and CarPlay.
    static let shared = PodcastPlayer()

    private(set) var episode: Episode?
    private(set) var isPreparing = false
    private(set) var error: (any Error)?
    private(set) var elapsed: Double = 0
    private(set) var hasEnded = false
    private let player: AVPlayer

    @ObservationIgnored private let sessionControl: SessionControl
    @ObservationIgnored private var activation: Task<Void, Never>?
    @ObservationIgnored private var revision = 0
    private var wantsPlayback = false
    @ObservationIgnored private var itemObservation: NSKeyValueObservation?
    @ObservationIgnored private var observers: [NSObjectProtocol] = []
    @ObservationIgnored private var timeObserver: Any?
    private var pendingPosition: Double?
    @ObservationIgnored private var pendingSeek: Task<Void, Never>?
    @ObservationIgnored private var seekRevision = 0
    @ObservationIgnored private var isSeeking = false
    #if os(watchOS)
    @ObservationIgnored private var playbackObservation: NSKeyValueObservation?
    @ObservationIgnored private var durationObservation: NSKeyValueObservation?
    #elseif os(iOS) || os(tvOS)
    @ObservationIgnored private var nowPlayingSession: MPNowPlayingSession?
    #endif
    #if !os(macOS)
    @ObservationIgnored private var remoteCommands: [(command: MPRemoteCommand, target: Any)] = []
    @ObservationIgnored private var resumeAfterInterruption = false
    #endif

    init(sessionControl: SessionControl? = nil) {
        // This must be enabled before the first AVPlayer or AVPlayerItem, including in previews and tests.
        Self.enableObservation()
        player = AVPlayer()
        let session = PlaybackAudioSession()
        self.sessionControl = sessionControl ?? { try await session.setActive($0, revision: $1) }
        timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 1, preferredTimescale: 600), queue: .main) {
            @Sendable [weak self] _ in
            Task { @MainActor in
                guard let self, self.episode != nil, !self.isSeeking else { return }
                let seconds = self.player.currentTime().seconds
                if seconds.isFinite { self.elapsed = max(0, seconds) }
            }
        }
        observePlaybackEvents()
        #if !os(macOS)
        configureRemoteCommands()
        observeAudioSession()
        #endif
    }

    isolated deinit {
        activation?.cancel()
        pendingSeek?.cancel()
        if let timeObserver { player.removeTimeObserver(timeObserver) }
        for observer in observers { NotificationCenter.default.removeObserver(observer) }
        #if !os(macOS)
        for (command, target) in remoteCommands { command.removeTarget(target) }
        #endif
    }

    private static let observationEnabled: Void = { AVPlayer.isObservationEnabled = true }()

    private static func enableObservation() { _ = observationEnabled }

    var isPlaying: Bool {
        wantsPlayback && (isPreparing || (!hasEnded && player.currentItem?.status != .failed && player.timeControlStatus != .paused))
    }

    var duration: Double {
        guard let seconds = player.currentItem?.duration.seconds, seconds.isFinite, seconds > 0 else { return 0 }
        return seconds
    }

    func isPlaying(_ episode: Episode) -> Bool { isPlaying(id: episode.id) }

    func isPlaying(id: Episode.ID) -> Bool { episode?.id == id && isPlaying }

    func toggle(_ episode: Episode) {
        if self.episode?.id == episode.id, isPlaying {
            pause()
        } else {
            play(episode)
        }
    }

    /// Plays the episode, continuing it if it's already playing.
    func play(_ episode: Episode) {
        if self.episode != episode || error != nil || player.currentItem?.status == .failed {
            load(episode)
        }
        play()
    }

    func togglePlayback() {
        if let episode { toggle(episode) }
    }

    func play() {
        guard episode != nil, !isPlaying else { return }
        if error != nil || player.currentItem?.status == .failed, let episode { load(episode) }
        revision += 1
        let revision = revision
        error = nil
        wantsPlayback = true
        isPreparing = true
        activation = Task { [weak self] in
            guard let self else { return }
            defer {
                if self.revision == revision {
                    isPreparing = false
                    activation = nil
                }
            }
            do {
                try await sessionControl(true, revision)
                try Task.checkCancellation()
                #if os(iOS) || os(tvOS)
                _ = await nowPlayingSession?.becomeActiveIfPossible()
                #endif
                if hasEnded {
                    await player.seek(to: .zero)
                    if self.revision == revision { elapsed = 0 }
                }
                try Task.checkCancellation()
                guard self.revision == revision else { return }
                hasEnded = false
                player.play()
            } catch {
                guard self.revision == revision, !Task.isCancelled else { return }
                fail(error)
            }
        }
    }

    func pause() {
        revision += 1
        activation?.cancel()
        activation = nil
        isPreparing = false
        wantsPlayback = false
        player.pause()
        #if !os(macOS)
        resumeAfterInterruption = false
        #endif
        let revision = revision
        let sessionControl = sessionControl
        Task {
            do { try await sessionControl(false, revision) } catch {
                Logger.playback.error("Couldn't release audio session: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    func stop() {
        cancelPendingSeek()
        pause()
        player.replaceCurrentItem(with: nil)
        itemObservation = nil
        seekRevision += 1
        isSeeking = false
        episode = nil
        #if os(watchOS)
        durationObservation = nil
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        #endif
        elapsed = 0
        error = nil
        hasEnded = false
    }

    /// The slider can disappear before it reports the end of a drag. Keep the last move with the player so
    /// closing Now Playing or leaving the episode still seeks to the position the reader chose.
    var sliderPosition: Double {
        get { pendingPosition ?? min(elapsed, duration) }
        set {
            guard newValue.isFinite, duration > 0 else { return }
            let target = min(max(0, newValue), duration)
            pendingSeek?.cancel()
            pendingPosition = target
            pendingSeek = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(250))
                guard let self, !Task.isCancelled else { return }
                pendingSeek = nil
                seek(to: target)
            }
        }
    }

    private func cancelPendingSeek() {
        pendingSeek?.cancel()
        pendingSeek = nil
        pendingPosition = nil
    }

    func seek(to seconds: Double) {
        guard seconds.isFinite, duration > 0 else { return }
        cancelPendingSeek()
        hasEnded = false
        let target = min(max(0, seconds), duration)
        seekRevision += 1
        let revision = seekRevision
        isSeeking = true
        elapsed = target
        player.seek(to: CMTime(seconds: target, preferredTimescale: 600)) { @Sendable [weak self] _ in
            Task { @MainActor in
                guard let self, self.seekRevision == revision else { return }
                self.isSeeking = false
            }
        }
        #if os(watchOS)
        updateNowPlaying()
        #endif
    }

    func skip(by seconds: Double) { seek(to: sliderPosition + seconds) }

    private func load(_ episode: Episode) {
        cancelPendingSeek()
        pause()
        let item = AVPlayerItem(url: episode.url)
        #if os(iOS) || os(tvOS)
        item.nowPlayingInfo = [MPMediaItemPropertyTitle: episode.title, MPMediaItemPropertyArtist: String(localized: .appName)]
        #endif
        self.episode = episode
        seekRevision += 1
        isSeeking = false
        elapsed = 0
        hasEnded = false
        error = nil
        let identity = ObjectIdentifier(item)
        itemObservation = item.observe(\.status, options: [.new]) { @Sendable [weak self] item, _ in
            guard item.status == .failed else { return }
            let error = item.error ?? PlaybackError.unavailable
            Task { @MainActor in
                guard let self, self.player.currentItem.map(ObjectIdentifier.init) == identity else { return }
                self.fail(error)
            }
        }
        player.replaceCurrentItem(with: item)
        #if os(watchOS)
        durationObservation = item.observe(\.duration, options: [.new]) { @Sendable [weak self] _, _ in
            Task { @MainActor in
                guard let self, self.player.currentItem.map(ObjectIdentifier.init) == identity else { return }
                self.updateNowPlaying()
            }
        }
        updateNowPlaying()
        #endif
    }

    #if os(watchOS)
    private func updateNowPlaying() {
        guard let episode else { return }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: episode.title,
            MPMediaItemPropertyArtist: String(localized: .appName),
            MPMediaItemPropertyPlaybackDuration: duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed,
            MPNowPlayingInfoPropertyPlaybackRate: player.timeControlStatus == .playing ? player.rate : 0,
        ]
    }
    #endif

    private func observePlaybackEvents() {
        observers.append(
            NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: nil) {
                @Sendable [weak self] notification in
                guard let item = notification.object as? AVPlayerItem else { return }
                let identity = ObjectIdentifier(item)
                Task { @MainActor in
                    guard let self, self.player.currentItem.map(ObjectIdentifier.init) == identity else { return }
                    self.pause()
                    self.hasEnded = true
                }
            })
        observers.append(
            NotificationCenter.default.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: nil, queue: nil) {
                @Sendable [weak self] notification in
                guard let item = notification.object as? AVPlayerItem else { return }
                let identity = ObjectIdentifier(item)
                let error = notification.userInfo?[AVPlayerItemFailedToPlayToEndTimeErrorKey] as? any Error ?? PlaybackError.unavailable
                Task { @MainActor in
                    guard let self, self.player.currentItem.map(ObjectIdentifier.init) == identity else { return }
                    self.fail(error)
                }
            })
    }

    private func fail(_ error: any Error) {
        cancelPendingSeek()
        pause()
        self.error = error
        Logger.playback.error("Playback failed: \(error.localizedDescription, privacy: .public)")
    }

    #if !os(macOS)
    private func configureRemoteCommands() {
        #if os(watchOS)
        // MPNowPlayingSession is unavailable on watchOS. Publish when playback actually starts, buffers or pauses.
        playbackObservation = player.observe(\.timeControlStatus, options: [.new]) { @Sendable [weak self] _, _ in
            Task { @MainActor in self?.updateNowPlaying() }
        }
        let commands = MPRemoteCommandCenter.shared()
        #else
        let session = MPNowPlayingSession(players: [player])
        session.automaticallyPublishesNowPlayingInfo = true
        nowPlayingSession = session
        let commands = session.remoteCommandCenter
        #endif
        commands.skipBackwardCommand.preferredIntervals = [15]
        commands.skipForwardCommand.preferredIntervals = [15]
        handle(commands.playCommand) { $0.play() }
        handle(commands.pauseCommand) { $0.pause() }
        handle(commands.togglePlayPauseCommand) { $0.togglePlayback() }
        handle(commands.skipBackwardCommand) { $0.skip(by: -15) }
        handle(commands.skipForwardCommand) { $0.skip(by: 15) }
        let target = commands.changePlaybackPositionCommand.addTarget { @Sendable [weak self] event in
            guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            let position = event.positionTime
            Task { @MainActor in self?.seek(to: position) }
            return .success
        }
        remoteCommands.append((commands.changePlaybackPositionCommand, target))
    }

    /// Handles a remote command on the main actor until the player is released.
    private func handle(_ command: MPRemoteCommand, _ action: @escaping @MainActor @Sendable (PodcastPlayer) -> Void) {
        let target = command.addTarget { @Sendable [weak self] _ in
            Task { @MainActor in
                if let self { action(self) }
            }
            return .success
        }
        remoteCommands.append((command, target))
    }

    private func observeAudioSession() {
        observers.append(
            NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) {
                @Sendable [weak self] notification in
                let type = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
                let options = notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt ?? 0
                Task { @MainActor in
                    guard let self else { return }
                    if type == AVAudioSession.InterruptionType.began.rawValue {
                        let wasPlaying = self.wantsPlayback
                        self.pause()
                        self.resumeAfterInterruption = wasPlaying
                    } else if type == AVAudioSession.InterruptionType.ended.rawValue {
                        let shouldResume =
                            self.resumeAfterInterruption && AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume)
                        self.resumeAfterInterruption = false
                        if shouldResume { self.play() }
                    }
                }
            })
        observers.append(
            NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: nil) {
                @Sendable [weak self] notification in
                let reason = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt
                if reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
                    Task { @MainActor in self?.pause() }
                }
            })
    }
    #endif
}

private actor PlaybackAudioSession {
    private var revision = 0

    #if os(watchOS)
    private var activation: Task<Bool, any Error>?
    #endif

    func setActive(_ active: Bool, revision: Int) async throws {
        guard revision >= self.revision else { return }
        self.revision = revision
        #if !os(macOS)
        #if os(watchOS)
        // Activation may wait for the route picker. Finish it before applying a newer play or pause.
        if let activation {
            _ = await activation.result
            guard revision == self.revision else { return }
            self.activation = nil
        }
        #endif
        let session = AVAudioSession.sharedInstance()
        if active {
            try session.setCategory(.playback, mode: .spokenAudio, policy: .longFormAudio)
            #if os(watchOS)
            let task = Task { try await session.activate(options: []) }
            activation = task
            defer { if revision == self.revision { activation = nil } }
            guard try await task.value else { throw PlaybackError.unavailable }
            return
            #endif
        }
        try session.setActive(active, options: active ? [] : .notifyOthersOnDeactivation)
        #endif
    }
}

nonisolated enum PlaybackError: LocalizedError {
    case unavailable

    var errorDescription: String? { String(inAppLanguage: "playbackUnavailable") }
}
