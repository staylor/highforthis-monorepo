package com.highforthis.core

import com.highforthis.core.model.NextShowMemory
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.NextShowStorage
import com.highforthis.core.model.PlayableEpisode
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.WatchShowDestination
import com.highforthis.core.model.WatchShowLink
import com.highforthis.core.playback.MAX_BROWSABLE_EPISODES
import com.highforthis.core.playback.PlaybackEngine
import com.highforthis.core.playback.PlaybackEngineCallbacks
import com.highforthis.core.playback.PlaybackStatus
import com.highforthis.core.playback.PodcastPlayer
import com.highforthis.core.playback.episodeBrowseRange
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PodcastAndWatchTests {
    private class FakePlaybackEngine : PlaybackEngine {
        override var callbacks: PlaybackEngineCallbacks? = null
        var loadedEpisode: PlayableEpisode? = null
        var activationGate: CompletableDeferred<Unit>? = null
        var seekGate: CompletableDeferred<Unit>? = null
        var playCalls = 0
        var pauseCalls = 0
        var position = 0.0
        var duration = 120.0
        var active = false
        var failed = false
        val activatedRevisions = mutableListOf<Int>()
        val deactivatedRevisions = mutableListOf<Int>()

        override fun load(episode: PlayableEpisode) {
            loadedEpisode = episode
            failed = false
            position = 0.0
        }

        override suspend fun activate(revision: Int) {
            activatedRevisions.add(revision)
            activationGate?.await()
        }

        override suspend fun deactivate(revision: Int) {
            deactivatedRevisions.add(revision)
        }

        override fun play() {
            playCalls += 1
            active = true
            callbacks?.onPlaybackStateChanged(isPlaying = true, durationSeconds = duration)
        }

        override fun pause() {
            pauseCalls += 1
            active = false
            callbacks?.onPlaybackStateChanged(isPlaying = false, durationSeconds = duration)
        }

        override fun stop() {
            active = false
            loadedEpisode = null
            position = 0.0
        }

        override suspend fun seekTo(seconds: Double) {
            seekGate?.await()
            position = seconds
        }

        override fun currentPositionSeconds(): Double = position

        override fun durationSeconds(): Double = duration

        override fun isActivelyPlaying(): Boolean = active

        override fun hasFailedItem(): Boolean = failed
    }

    private class InMemoryNextShowStorage : NextShowStorage {
        private var stored: String? = null

        override fun read(): String? = stored

        override fun write(raw: String) {
            stored = raw
        }
    }

    @Test
    fun podcastEpisodeFormattingAndPreview() {
        TestLocaleFormats.install()
        assertEquals("15 min", PodcastEpisode.formatDuration(900.0, wide = false))
        assertEquals("15 minutes", PodcastEpisode.formatDuration(900.0, wide = true))
        assertEquals("1 hr, 2 min", PodcastEpisode.formatDuration(3_720.0, wide = false))
        assertEquals("1 hour, 2 minutes", PodcastEpisode.formatDuration(3_720.0, wide = true))
        assertNull(PodcastEpisode.formatDuration(0.0))
        assertNull(PodcastEpisode.formatDuration(Double.NaN))
        assertEquals("2:05", PodcastEpisode.formatElapsed(125.0))
        assertEquals("1:02:05", PodcastEpisode.formatElapsed(3_725.0))
        assertEquals("Line one line two", PodcastEpisode.preview("  Line one\n\t  line   two  "))
    }

    @Test
    fun episodeBrowsePagesNeverExceedTheSizeAskedForAndEndAtTheLimit() {
        // A browser that doesn't page asks for one page of Int.MAX_VALUE.
        assertEquals(0 until MAX_BROWSABLE_EPISODES, episodeBrowseRange(page = 0, pageSize = Int.MAX_VALUE))
        assertNull(episodeBrowseRange(page = 1, pageSize = Int.MAX_VALUE))

        assertEquals(0 until 10, episodeBrowseRange(page = 0, pageSize = 10))
        assertEquals(30 until 40, episodeBrowseRange(page = 3, pageSize = 10))
        assertEquals(20 until 40, episodeBrowseRange(page = 1, pageSize = 20))

        // The last page stops at the limit, and the pages after it are empty.
        assertEquals(90 until MAX_BROWSABLE_EPISODES, episodeBrowseRange(page = 6, pageSize = 15))
        assertNull(episodeBrowseRange(page = 10, pageSize = 10))
        assertNull(episodeBrowseRange(page = Int.MAX_VALUE, pageSize = Int.MAX_VALUE))

        assertNull(episodeBrowseRange(page = -1, pageSize = 10))
        assertNull(episodeBrowseRange(page = 0, pageSize = 0))
    }

    @Test
    fun episodeChangesSkipProgressAndPauseButIncludeSwitchesAndStop() =
        runTest {
            val engine = FakePlaybackEngine()
            val player = PodcastPlayer(engine, scope = TestScope(testScheduler))
            val first = PlayableEpisode("ep-1", "First", "https://audio.test/1.mp3")
            val second = PlayableEpisode("ep-2", "Second", "https://audio.test/2.mp3")
            val episodes = mutableListOf<PlayableEpisode?>()
            player.episodeChanges.onEach { episodes.add(it) }.launchIn(backgroundScope)
            runCurrent()

            player.play(first)
            runCurrent()
            engine.position = 10.0
            advanceTimeBy(1_001L)
            assertEquals(10.0, player.state.value.elapsedSeconds, 0.01)
            player.pause()
            runCurrent()
            player.play(second)
            runCurrent()
            player.stop()
            runCurrent()

            assertEquals(listOf(null, first, second, null), episodes)
        }

    @Test
    fun statusStaysTheSameWhileThePositionMoves() =
        runTest {
            val engine = FakePlaybackEngine()
            val player = PodcastPlayer(engine, scope = TestScope(testScheduler))
            player.play(PlayableEpisode("ep-1", "First", "https://audio.test/1.mp3"))
            advanceTimeBy(1_001L)
            val positions = mutableListOf<Double>()
            val statuses = mutableListOf<PlaybackStatus>()
            player.state.onEach { positions.add(it.elapsedSeconds) }.launchIn(backgroundScope)
            player.status.onEach { statuses.add(it) }.launchIn(backgroundScope)
            runCurrent()

            for (second in 1..3) {
                engine.position = second.toDouble()
                advanceTimeBy(1_000L)
                runCurrent()
            }
            assertEquals(listOf(0.0, 1.0, 2.0, 3.0), positions)
            assertEquals(listOf(true), statuses.map { it.isPlaying })

            player.pause()
            runCurrent()
            assertEquals(listOf(true, false), statuses.map { it.isPlaying })
            player.stop()
        }

    @Test
    fun pauseDuringAsyncActivationPreventsLateStart() =
        runTest {
            val engine = FakePlaybackEngine()
            val gate = CompletableDeferred<Unit>()
            engine.activationGate = gate
            val player = PodcastPlayer(engine, scope = TestScope(testScheduler))
            val ep = PlayableEpisode("ep-1", "Episode 1", "https://audio.test/1.mp3")

            player.play(ep)
            runCurrent()
            assertTrue(player.state.value.isPreparing)
            assertTrue(player.isPlaying(ep))

            player.pause()
            gate.complete(Unit)
            runCurrent()

            assertFalse(player.isPlaying)
            assertEquals(0, engine.playCalls)
            player.stop()
        }

    @Test
    fun endedEpisodeReplaysFromZeroAndSeekPreventsTickerSnapback() =
        runTest {
            val engine = FakePlaybackEngine()
            val scope = TestScope(testScheduler)
            val player = PodcastPlayer(engine, scope = scope, tickIntervalMillis = 1_000L)
            val ep = PlayableEpisode("ep-1", "Episode 1", "https://audio.test/1.mp3")

            player.play(ep)
            runCurrent()
            assertTrue(player.isPlaying)

            // Hold seek open while 1s ticker fires with stale position 0.0
            val seekGate = CompletableDeferred<Unit>()
            engine.seekGate = seekGate
            player.seek(45.0)
            advanceTimeBy(1_500L)
            assertEquals(45.0, player.state.value.elapsedSeconds, 0.01)

            seekGate.complete(Unit)
            runCurrent()
            assertEquals(45.0, engine.position, 0.01)

            // Skip +15s clamps within duration
            engine.seekGate = null
            player.skip(15.0)
            runCurrent()
            assertEquals(60.0, player.state.value.elapsedSeconds, 0.01)

            // Playback ends then replaying resets to 0
            engine.callbacks?.onPlaybackEnded()
            runCurrent()
            assertTrue(player.state.value.hasEnded)
            assertFalse(player.isPlaying)

            player.play()
            runCurrent()
            assertFalse(player.state.value.hasEnded)
            assertEquals(0.0, engine.position, 0.01)
            assertTrue(player.isPlaying)
            player.stop()
        }

    @Test
    fun audioInterruptionsNoisyRouteAndErrorsBehavePredictably() =
        runTest {
            val engine = FakePlaybackEngine()
            val player = PodcastPlayer(engine, scope = TestScope(testScheduler))
            val ep = PlayableEpisode("ep-1", "Episode 1", "https://audio.test/1.mp3")

            player.play(ep)
            runCurrent()
            assertTrue(player.isPlaying)

            // Interruption while playing resumes when system permits
            engine.callbacks?.onAudioInterruptionBegan()
            runCurrent()
            assertFalse(player.isPlaying)
            engine.callbacks?.onAudioInterruptionEnded(shouldResume = true)
            runCurrent()
            assertTrue(player.isPlaying)

            // Becoming noisy (unplugged headphones) pauses
            engine.callbacks?.onAudioBecomingNoisy()
            runCurrent()
            assertFalse(player.isPlaying)

            // Interruption while already paused does not resume
            engine.callbacks?.onAudioInterruptionBegan()
            engine.callbacks?.onAudioInterruptionEnded(shouldResume = true)
            runCurrent()
            assertFalse(player.isPlaying)

            // Failure exposes error, keeps episode, and retry clears error & reloads
            player.play(ep)
            runCurrent()
            engine.failed = true
            engine.callbacks?.onPlaybackFailed(IllegalStateException("broken stream"))
            runCurrent()
            assertNotNull(player.state.value.error)
            assertEquals(ep, player.currentEpisode)
            assertFalse(player.isPlaying)

            player.play()
            runCurrent()
            assertNull(player.state.value.error)
            assertTrue(player.isPlaying)
            player.stop()
        }

    @Test
    fun externalMediaSessionResumeSyncsPlayingStateAndPauseStopsTicker() =
        runTest {
            val engine = FakePlaybackEngine()
            val scope = TestScope(testScheduler)
            val player = PodcastPlayer(engine, scope = scope, tickIntervalMillis = 1_000L)
            val ep = PlayableEpisode("ep-1", "Episode 1", "https://audio.test/1.mp3")

            player.play(ep)
            runCurrent()
            assertTrue(player.isPlaying)

            player.pause()
            runCurrent()
            assertFalse(player.isPlaying)

            // Advancing clock while paused does not poll stale engine positions
            engine.position = 33.0
            advanceTimeBy(5_000L)
            assertEquals(0.0, player.state.value.elapsedSeconds, 0.01)

            // External resume (e.g. Lock Screen / Bluetooth / Android Auto MediaSession)
            engine.active = true
            engine.callbacks?.onPlaybackStateChanged(isPlaying = true, durationSeconds = 120.0)
            runCurrent()
            assertTrue(player.isPlaying)
            assertTrue(player.state.value.isPlaying)

            // External seek updates elapsed position immediately
            engine.callbacks?.onPositionChanged(48.0)
            assertEquals(48.0, player.state.value.elapsedSeconds, 0.01)

            player.close()
        }

    @Test
    fun nextShowMemoryBackoffAndNewYorkMidnightExpiry() {
        var now = Instant.parse("2026-11-05T15:00:00Z") // 10:00 AM EST
        val storage = InMemoryNextShowStorage()
        val memory = NextShowMemory(storage, clockNow = { now })

        val show = NextShowSnapshot("show-1", "Evening Set", "Sample Hall", "2026-11-05")
        val ok = memory.recordSuccess(show)
        assertEquals(show, ok.show)
        assertEquals(Duration.ofHours(3), Duration.between(now, ok.nextRefreshAt))

        // Failure backoff: 15, 30, 60, capped at 60
        assertEquals(15L, Duration.between(now, memory.recordFailure().nextRefreshAt).toMinutes())
        assertEquals(30L, Duration.between(now, memory.recordFailure().nextRefreshAt).toMinutes())
        assertEquals(60L, Duration.between(now, memory.recordFailure().nextRefreshAt).toMinutes())
        assertEquals(60L, Duration.between(now, memory.recordFailure().nextRefreshAt).toMinutes())
        assertEquals(show, memory.currentFallback())

        // Cross New York midnight to 2026-11-06 -> yesterday's show is expired
        now = Instant.parse("2026-11-06T05:05:00Z")
        assertNull(memory.currentFallback())
        assertNull(memory.recordFailure().show)
    }

    @Test
    fun watchShowLinkBuildsAndParsesStrictly() {
        val detailUri = WatchShowLink.buildUri("show-2025-0", "Evening Set 1")
        assertEquals("highforthis://shows?id=show-2025-0&title=Evening%20Set%201", detailUri)
        assertEquals(
            WatchShowDestination.ShowDetail(id = "show-2025-0", title = "Evening Set 1"),
            WatchShowLink.parse(detailUri),
        )

        val listUri = WatchShowLink.buildUri()
        assertEquals("highforthis://shows", listUri)
        assertEquals(WatchShowDestination.UpcomingList, WatchShowLink.parse(listUri))

        val plusTitleUri = WatchShowLink.buildUri("show+1", "Florence + The Machine")
        assertEquals(
            WatchShowDestination.ShowDetail(id = "show+1", title = "Florence + The Machine"),
            WatchShowLink.parse(plusTitleUri),
        )
        assertEquals(
            WatchShowDestination.ShowDetail(id = "show-1", title = "A + B"),
            WatchShowLink.parse("highforthis://shows?id=show-1&id=ignored&title=A%20+%20B"),
        )

        assertNull(WatchShowLink.parse("https://highforthis.com/shows"))
        assertNull(WatchShowLink.parse("highforthis://podcasts"))
        assertNull(WatchShowLink.parse("highforthis://shows/extra"))
        assertNull(WatchShowLink.parse("highforthis://shows?id=%ZZ"))
    }
}
