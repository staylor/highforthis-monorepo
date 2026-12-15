package com.highforthis.core.playback

import com.highforthis.core.model.PlayableEpisode
import java.io.Closeable
import kotlin.math.max
import kotlin.math.min
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

class PlaybackUnavailableException(
    message: String = "This episode could not be played. Check your connection and try again.",
    cause: Throwable? = null,
) : Exception(message, cause)

data class PlaybackSnapshot(
    val episode: PlayableEpisode? = null,
    val isPreparing: Boolean = false,
    val isPlaying: Boolean = false,
    val elapsedSeconds: Double = 0.0,
    val durationSeconds: Double = 0.0,
    val hasEnded: Boolean = false,
    val error: Throwable? = null,
) {
    val status: PlaybackStatus
        get() = PlaybackStatus(episode, isPreparing, isPlaying, durationSeconds, error)

    fun isPlayingEpisode(id: String): Boolean = episode?.id == id && isPlaying
}

/** What a [PlaybackSnapshot] says apart from the position, which changes every second while an episode plays. */
data class PlaybackStatus(
    val episode: PlayableEpisode? = null,
    val isPreparing: Boolean = false,
    val isPlaying: Boolean = false,
    val durationSeconds: Double = 0.0,
    val error: Throwable? = null,
)

interface PlaybackEngineCallbacks {
    fun onPlaybackStateChanged(
        isPlaying: Boolean,
        durationSeconds: Double,
    )

    fun onPlaybackEnded()

    fun onPlaybackFailed(error: Throwable)

    fun onAudioInterruptionBegan()

    fun onAudioInterruptionEnded(shouldResume: Boolean)

    fun onAudioBecomingNoisy()

    fun onPositionChanged(positionSeconds: Double) {}

    fun onExternalEpisodeChanged(
        episode: PlayableEpisode?,
        positionSeconds: Double,
        durationSeconds: Double,
    ) {}
}

interface PlaybackEngine {
    var callbacks: PlaybackEngineCallbacks?

    fun load(episode: PlayableEpisode)

    suspend fun activate(revision: Int)

    suspend fun deactivate(revision: Int)

    fun play()

    fun pause()

    fun stop()

    suspend fun seekTo(seconds: Double)

    fun currentPositionSeconds(): Double

    fun durationSeconds(): Double

    fun isActivelyPlaying(): Boolean

    fun hasFailedItem(): Boolean

    fun release() {}
}

/**
 * Shared podcast playback state machine with revision-guarded activation, seek-snap protection,
 * audio-interruption resumption, and error recovery.
 */
class PodcastPlayer(
    private val engine: PlaybackEngine,
    private val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
    private val tickIntervalMillis: Long = 1_000L,
) : PlaybackEngineCallbacks,
    Closeable {
    private val _state = MutableStateFlow(PlaybackSnapshot())
    val state: StateFlow<PlaybackSnapshot> = _state.asStateFlow()

    private val _status = MutableStateFlow(PlaybackStatus())

    /** For buttons, titles and errors. Collect [state] only where the position is shown, as that updates every second. */
    val status: StateFlow<PlaybackStatus> = _status.asStateFlow()

    // Navigation and episode titles only change with the episode, not with each tick of the player.
    val episodeChanges = state.map { it.episode }.distinctUntilChanged()

    private var episode: PlayableEpisode? = null
    private var isPreparing = false
    private var wantsPlayback = false
    private var hasEnded = false
    private var error: Throwable? = null
    private var elapsedSeconds = 0.0
    private var durationSeconds = 0.0
    private var enginePlaying = false
    private var resumeAfterInterruption = false

    private var revision = 0
    private var activationJob: Job? = null
    private var seekRevision = 0
    private var isSeeking = false
    private var seekJob: Job? = null
    private var tickerJob: Job? = null

    init {
        engine.callbacks = this
    }

    val currentEpisode: PlayableEpisode?
        get() = episode

    val isPlaying: Boolean
        get() = computeIsPlaying()

    fun isPlaying(episode: PlayableEpisode): Boolean = isPlaying(episode.id)

    fun isPlaying(episodeId: String): Boolean = episode?.id == episodeId && computeIsPlaying()

    fun toggle(episode: PlayableEpisode) {
        if (this.episode?.id == episode.id && computeIsPlaying()) {
            pause()
        } else {
            play(episode)
        }
    }

    fun togglePlayback() {
        episode?.let { toggle(it) }
    }

    fun play(episode: PlayableEpisode) {
        if (this.episode != episode || error != null || engine.hasFailedItem()) {
            load(episode)
        }
        play()
    }

    fun play() {
        val current = episode ?: return
        if (computeIsPlaying()) return
        if (error != null || engine.hasFailedItem()) {
            load(current)
        }

        revision += 1
        val currentRevision = revision
        error = null
        wantsPlayback = true
        isPreparing = true
        publish()

        activationJob?.cancel()
        activationJob =
            scope.launch {
                try {
                    engine.activate(currentRevision)
                    if (revision != currentRevision) return@launch
                    if (hasEnded) {
                        engine.seekTo(0.0)
                        if (revision != currentRevision) return@launch
                        elapsedSeconds = 0.0
                    }
                    hasEnded = false
                    isPreparing = false
                    engine.play()
                    enginePlaying = engine.isActivelyPlaying()
                    ensureTickerRunning()
                    publish()
                } catch (ce: CancellationException) {
                    throw ce
                } catch (t: Throwable) {
                    if (revision == currentRevision) {
                        fail(t)
                    }
                } finally {
                    if (revision == currentRevision) {
                        isPreparing = false
                        activationJob = null
                        publish()
                    }
                }
            }
    }

    fun pause() {
        revision += 1
        val currentRevision = revision
        activationJob?.cancel()
        activationJob = null
        tickerJob?.cancel()
        tickerJob = null
        isPreparing = false
        wantsPlayback = false
        resumeAfterInterruption = false
        enginePlaying = false
        engine.pause()
        publish()

        scope.launch {
            try {
                engine.deactivate(currentRevision)
            } catch (ce: CancellationException) {
                throw ce
            } catch (_: Throwable) {
                // Ignore audio-session release errors.
            }
        }
    }

    fun stop() {
        pause()
        seekRevision += 1
        seekJob?.cancel()
        seekJob = null
        isSeeking = false
        tickerJob?.cancel()
        tickerJob = null
        engine.stop()
        episode = null
        elapsedSeconds = 0.0
        durationSeconds = 0.0
        hasEnded = false
        error = null
        publish()
    }

    override fun close() {
        activationJob?.cancel()
        activationJob = null
        seekJob?.cancel()
        seekJob = null
        tickerJob?.cancel()
        tickerJob = null
        engine.callbacks = null
        engine.release()
        scope.cancel()
    }

    fun seek(toSeconds: Double) {
        if (!toSeconds.isFinite() || durationSeconds <= 0.0) return
        hasEnded = false
        val target = min(max(0.0, toSeconds), durationSeconds)
        seekRevision += 1
        val currentSeekRevision = seekRevision
        isSeeking = true
        elapsedSeconds = target
        publish()

        seekJob?.cancel()
        seekJob =
            scope.launch {
                try {
                    engine.seekTo(target)
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Throwable) {
                    // Ignore transient engine seek errors.
                } finally {
                    if (seekRevision == currentSeekRevision) {
                        isSeeking = false
                    }
                }
            }
    }

    fun skip(bySeconds: Double) {
        seek(elapsedSeconds + bySeconds)
    }

    private fun load(episode: PlayableEpisode) {
        pause()
        this.episode = episode
        seekRevision += 1
        seekJob?.cancel()
        seekJob = null
        isSeeking = false
        elapsedSeconds = 0.0
        durationSeconds = 0.0
        hasEnded = false
        error = null
        engine.load(episode)
        durationSeconds = sanitizeDuration(engine.durationSeconds())
        publish()
    }

    override fun onPlaybackStateChanged(
        isPlaying: Boolean,
        durationSeconds: Double,
    ) {
        enginePlaying = isPlaying
        val sanitized = sanitizeDuration(durationSeconds)
        if (sanitized > 0.0) {
            this.durationSeconds = sanitized
        }
        if (isPlaying && episode != null) {
            wantsPlayback = true
            hasEnded = false
            error = null
            ensureTickerRunning()
        } else if (!isPlaying && !isPreparing) {
            wantsPlayback = false
            tickerJob?.cancel()
            tickerJob = null
        }
        publish()
    }

    override fun onPositionChanged(positionSeconds: Double) {
        if (!isSeeking && positionSeconds.isFinite() && positionSeconds >= 0.0) {
            elapsedSeconds = positionSeconds
            publish()
        }
    }

    override fun onExternalEpisodeChanged(
        episode: PlayableEpisode?,
        positionSeconds: Double,
        durationSeconds: Double,
    ) {
        if (episode == null) return
        if (this.episode?.id != episode.id) {
            this.episode = episode
            hasEnded = false
            error = null
        }
        if (!isSeeking && positionSeconds.isFinite() && positionSeconds >= 0.0) {
            this.elapsedSeconds = positionSeconds
        }
        val sanitized = sanitizeDuration(durationSeconds)
        if (sanitized > 0.0) {
            this.durationSeconds = sanitized
        }
        publish()
    }

    override fun onPlaybackEnded() {
        pause()
        hasEnded = true
        if (durationSeconds > 0.0) {
            elapsedSeconds = durationSeconds
        }
        publish()
    }

    override fun onPlaybackFailed(error: Throwable) {
        fail(error)
    }

    override fun onAudioInterruptionBegan() {
        val wasPlaying = wantsPlayback
        pause()
        resumeAfterInterruption = wasPlaying
    }

    override fun onAudioInterruptionEnded(shouldResume: Boolean) {
        val resume = resumeAfterInterruption && shouldResume
        resumeAfterInterruption = false
        if (resume) {
            play()
        }
    }

    override fun onAudioBecomingNoisy() {
        pause()
    }

    private fun fail(cause: Throwable) {
        pause()
        error = cause
        publish()
    }

    private fun ensureTickerRunning() {
        if (tickerJob?.isActive == true) return
        tickerJob =
            scope.launch {
                while (isActive && episode != null) {
                    delay(tickIntervalMillis)
                    if (episode != null && !isSeeking) {
                        val pos = engine.currentPositionSeconds()
                        if (pos.isFinite() && pos >= 0.0) {
                            elapsedSeconds = pos
                        }
                        val dur = sanitizeDuration(engine.durationSeconds())
                        if (dur > 0.0) {
                            durationSeconds = dur
                        }
                        publish()
                    }
                }
            }
    }

    private fun computeIsPlaying(): Boolean = wantsPlayback && (isPreparing || (!hasEnded && !engine.hasFailedItem() && enginePlaying))

    private fun sanitizeDuration(seconds: Double): Double = if (seconds.isFinite() && seconds > 0.0) seconds else 0.0

    private fun publish() {
        val snapshot =
            PlaybackSnapshot(
                episode = episode,
                isPreparing = isPreparing,
                isPlaying = computeIsPlaying(),
                elapsedSeconds = elapsedSeconds,
                durationSeconds = durationSeconds,
                hasEnded = hasEnded,
                error = error,
            )
        _state.value = snapshot
        _status.value = snapshot.status
    }

    companion object {
        const val SKIP_INTERVAL_SECONDS = 15.0
    }
}
