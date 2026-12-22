package com.highforthis.core.playback

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.os.Looper
import androidx.annotation.OptIn
import androidx.core.net.toUri
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.RenderersFactory
import androidx.media3.exoplayer.audio.MediaCodecAudioRenderer
import androidx.media3.exoplayer.mediacodec.MediaCodecSelector
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import androidx.media3.extractor.ExtractorsFactory
import androidx.media3.extractor.flac.FlacExtractor
import androidx.media3.extractor.mp3.Mp3Extractor
import androidx.media3.extractor.mp4.FragmentedMp4Extractor
import androidx.media3.extractor.mp4.Mp4Extractor
import androidx.media3.extractor.ogg.OggExtractor
import androidx.media3.extractor.text.SubtitleParser
import androidx.media3.extractor.ts.AdtsExtractor
import androidx.media3.extractor.wav.WavExtractor
import androidx.media3.session.CommandButton
import androidx.media3.session.LibraryResult
import androidx.media3.session.MediaController
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionError
import androidx.media3.session.SessionToken
import com.apollographql.apollo.api.Optional
import com.google.common.collect.ImmutableList
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.highforthis.api.PodcastQuery
import com.highforthis.api.PodcastsQuery
import com.highforthis.core.R
import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.PlayableEpisode
import com.highforthis.core.model.PodcastEpisode
import kotlin.math.roundToLong
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.guava.future
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/**
 * Background Media3 service providing Lock Screen / Notification / Bluetooth / Android Auto
 * media playback and podcast episode browsing.
 */
class PodcastPlaybackService : MediaLibraryService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var mediaLibrarySession: MediaLibrarySession? = null

    @OptIn(UnstableApi::class)
    override fun onCreate() {
        super.onCreate()
        val audioAttributes =
            AudioAttributes
                .Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
                .build()

        // Only an audio renderer and the audio types that graphql/src/uploads/mediaTypes.ts takes. By default ExoPlayer
        // links its video, text and image renderers and every format it knows, and R8 can't drop them.
        val renderers =
            RenderersFactory { handler, _, listener, _, _ ->
                arrayOf(MediaCodecAudioRenderer(this, MediaCodecSelector.DEFAULT, handler, listener))
            }
        val extractors =
            ExtractorsFactory {
                arrayOf(
                    FlacExtractor(),
                    WavExtractor(),
                    Mp4Extractor(SubtitleParser.Factory.UNSUPPORTED, Mp4Extractor.FLAG_EMIT_RAW_SUBTITLE_DATA),
                    FragmentedMp4Extractor(
                        SubtitleParser.Factory.UNSUPPORTED,
                        FragmentedMp4Extractor.FLAG_EMIT_RAW_SUBTITLE_DATA,
                    ),
                    OggExtractor(),
                    AdtsExtractor(AdtsExtractor.FLAG_ENABLE_CONSTANT_BITRATE_SEEKING),
                    Mp3Extractor(),
                )
            }
        // The tests play from an emulator's speaker
        val resolver = if (UITestFixtures.isEnabled) null else outputResolver?.invoke(this)
        val player =
            ExoPlayer
                .Builder(this, renderers, ProgressiveMediaSource.Factory(DefaultDataSource.Factory(this), extractors))
                .setAudioAttributes(audioAttributes, true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .setSeekBackIncrementMs(SKIP_INCREMENT_MS)
                .setSeekForwardIncrementMs(SKIP_INCREMENT_MS)
                .setSuppressPlaybackOnUnsuitableOutput(resolver != null)
                .build()
        resolver?.let(player::addListener)

        mediaLibrarySession =
            MediaLibrarySession
                .Builder(this, player, LibraryCallback(serviceScope, this))
                .setMediaButtonPreferences(skipButtons())
                .apply { openApp()?.let(::setSessionActivity) }
                .build()
    }

    /** The skips the app's own player has, for the lock screen and the notification on either side of play. */
    @OptIn(UnstableApi::class)
    private fun skipButtons(): List<CommandButton> =
        listOf(
            CommandButton
                .Builder(CommandButton.ICON_SKIP_BACK_15)
                .setPlayerCommand(Player.COMMAND_SEEK_BACK)
                .setDisplayName(getString(R.string.skip_backward))
                .build(),
            CommandButton
                .Builder(CommandButton.ICON_SKIP_FORWARD_15)
                .setPlayerCommand(Player.COMMAND_SEEK_FORWARD)
                .setDisplayName(getString(R.string.skip_forward))
                .build(),
        )

    /** What a tap on the notification does. The TV app has only the launcher entry that TVs look for. */
    private fun openApp(): PendingIntent? {
        val launcher =
            packageManager.getLaunchIntentForPackage(packageName)
                ?: packageManager.getLeanbackLaunchIntentForPackage(packageName)
                ?: return null
        return PendingIntent.getActivity(
            this,
            0,
            launcher,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaLibrarySession? = mediaLibrarySession

    override fun onDestroy() {
        mediaLibrarySession?.run {
            player.release()
            release()
        }
        mediaLibrarySession = null
        serviceScope.cancel()
        super.onDestroy()
    }

    private class LibraryCallback(
        private val scope: CoroutineScope,
        private val context: Context,
    ) : MediaLibrarySession.Callback {
        override fun onGetLibraryRoot(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            params: LibraryParams?,
        ): ListenableFuture<LibraryResult<MediaItem>> {
            val rootItem =
                MediaItem
                    .Builder()
                    .setMediaId(ROOT_ID)
                    .setMediaMetadata(
                        MediaMetadata
                            .Builder()
                            .setTitle(APP_ARTIST_NAME)
                            .setIsBrowsable(true)
                            .setIsPlayable(false)
                            .build(),
                    ).build()
            return Futures.immediateFuture(LibraryResult.ofItem(rootItem, params))
        }

        override fun onGetChildren(
            session: MediaLibrarySession,
            browser: MediaSession.ControllerInfo,
            parentId: String,
            page: Int,
            pageSize: Int,
            params: LibraryParams?,
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> {
            if (parentId == PODCASTS_ID) {
                val range =
                    episodeBrowseRange(page, pageSize)
                        ?: return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.of(), params))
                return episodeChildren(range, params)
            }
            // The root has one child and any other parent none, so neither has a second page.
            if (page > 0) {
                return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.of(), params))
            }
            if (parentId == ROOT_ID) {
                val podcastsTab =
                    MediaItem
                        .Builder()
                        .setMediaId(PODCASTS_ID)
                        .setMediaMetadata(
                            MediaMetadata
                                .Builder()
                                .setTitle(context.getString(R.string.podcast_episodes))
                                .setIsBrowsable(true)
                                .setIsPlayable(false)
                                .build(),
                        ).build()
                return Futures.immediateFuture(
                    LibraryResult.ofItemList(ImmutableList.of(podcastsTab), params),
                )
            }
            return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.of(), params))
        }

        /**
         * The episodes in [range], counted from the newest. Media3 rejects a page with more items
         * than the browser asked for, and the connection pages by cursor rather than by offset, so
         * this fetches every episode up to the end of the page and keeps the page's own.
         */
        private fun episodeChildren(
            range: IntRange,
            params: LibraryParams?,
        ): ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> =
            scope.future {
                try {
                    val data =
                        HighForThisClient.shared.data(
                            PodcastsQuery(after = Optional.absent(), first = range.last + 1),
                            cachePolicy = CachePolicy.CACHE_FIRST,
                        )
                    val items =
                        data.podcasts?.edges.orEmpty().drop(range.first).map { edge ->
                            val node = edge.node
                            MediaItem
                                .Builder()
                                .setMediaId("$EPISODE_PREFIX${node.id}")
                                .setMediaMetadata(
                                    MediaMetadata
                                        .Builder()
                                        .setTitle(node.title)
                                        .setArtist(APP_ARTIST_NAME)
                                        .setDescription(PodcastEpisode.preview(node.description))
                                        .setIsBrowsable(false)
                                        .setIsPlayable(node.audio != null)
                                        .build(),
                                ).build()
                        }
                    LibraryResult.ofItemList(ImmutableList.copyOf(items), params)
                } catch (ce: CancellationException) {
                    throw ce
                } catch (_: Throwable) {
                    LibraryResult.ofError(SessionError.ERROR_IO)
                }
            }

        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>,
        ): ListenableFuture<MutableList<MediaItem>> =
            scope.future {
                mediaItems
                    .map { item ->
                        if (item.localConfiguration != null) {
                            item
                        } else {
                            val podcast =
                                if (item.mediaId.startsWith(EPISODE_PREFIX)) {
                                    try {
                                        val id = item.mediaId.removePrefix(EPISODE_PREFIX)
                                        HighForThisClient.shared.data(PodcastQuery(id = id)).podcast
                                    } catch (ce: CancellationException) {
                                        throw ce
                                    } catch (_: Throwable) {
                                        null
                                    }
                                } else {
                                    null
                                }
                            // ExoPlayer throws on the session's thread when it is given an item without a
                            // URI, so a request with an item that cannot be resolved fails, as the default
                            // callback's does.
                            podcast?.let { PodcastEpisode.playable(it) }?.toMediaItem()
                                ?: throw UnsupportedOperationException("No audio for media item ${item.mediaId}")
                        }
                    }.toMutableList()
            }
    }

    companion object {
        const val APP_ARTIST_NAME = "High For This"
        const val SKIP_INCREMENT_MS = 15_000L
        private const val ROOT_ID = "root"
        private const val PODCASTS_ID = "podcasts"
        private const val EPISODE_PREFIX = "episode:"

        /** What asks for another output when there's only a watch's own speaker. The watch app sets it. */
        var outputResolver: ((Context) -> Player.Listener)? = null
    }
}

/** How many of the newest episodes a media browser can list. */
internal const val MAX_BROWSABLE_EPISODES = 100

/**
 * The episodes, counted from the newest, on a media browser's [page] of [pageSize], or null when
 * the page starts past the last browsable episode. A browser that doesn't page asks for a single
 * page of `Int.MAX_VALUE`.
 */
internal fun episodeBrowseRange(
    page: Int,
    pageSize: Int,
): IntRange? {
    if (page < 0 || pageSize < 1) return null
    val start = page.toLong() * pageSize
    val end = minOf(start + pageSize, MAX_BROWSABLE_EPISODES.toLong())
    return if (start < end) start.toInt() until end.toInt() else null
}

internal fun PlayableEpisode.toMediaItem(): MediaItem =
    MediaItem
        .Builder()
        .setMediaId("episode:$id")
        .setUri(mediaUri.toUri())
        .setMediaMetadata(
            MediaMetadata
                .Builder()
                .setTitle(title)
                .setArtist(PodcastPlaybackService.APP_ARTIST_NAME)
                .setIsBrowsable(false)
                .setIsPlayable(true)
                .build(),
        ).build()

/**
 * Connects [PodcastPlayer] to the background [PodcastPlaybackService] via Media3 [MediaController].
 */
class Media3PlaybackEngine(
    private val context: Context,
) : PlaybackEngine {
    override var callbacks: PlaybackEngineCallbacks? = null

    private val controllerMutex = Mutex()
    private var controller: MediaController? = null
    private var pendingEpisode: PlayableEpisode? = null
    private var failed = false

    private val playerListener =
        object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                syncMediaItemIfNeeded()
                reportPlaybackState()
            }

            override fun onPlayWhenReadyChanged(
                playWhenReady: Boolean,
                reason: Int,
            ) {
                reportPlaybackState()
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY) {
                    failed = false
                    syncMediaItemIfNeeded()
                    reportPlaybackState()
                } else if (playbackState == Player.STATE_ENDED) {
                    callbacks?.onPlaybackEnded()
                }
            }

            override fun onMediaItemTransition(
                mediaItem: MediaItem?,
                reason: Int,
            ) {
                syncMediaItemIfNeeded(mediaItem)
            }

            override fun onPositionDiscontinuity(
                oldPosition: Player.PositionInfo,
                newPosition: Player.PositionInfo,
                reason: Int,
            ) {
                val seconds = if (newPosition.positionMs >= 0L) newPosition.positionMs / 1_000.0 else 0.0
                callbacks?.onPositionChanged(seconds)
            }

            override fun onPlayerError(error: PlaybackException) {
                failed = true
                callbacks?.onPlaybackFailed(PlaybackUnavailableException(cause = error))
            }
        }

    /**
     * Reports [isActivelyPlaying] rather than the player's `isPlaying`, which is false while it
     * buffers after a seek or a stall although playback goes on, and which doesn't change when
     * playback is paused or resumed during that buffering.
     */
    private fun reportPlaybackState() {
        callbacks?.onPlaybackStateChanged(
            isPlaying = isActivelyPlaying(),
            durationSeconds = durationSeconds(),
        )
    }

    private fun syncMediaItemIfNeeded(item: MediaItem? = controller?.currentMediaItem) {
        val current = item ?: return
        if (!current.mediaId.startsWith("episode:")) return
        val id = current.mediaId.removePrefix("episode:")
        if (id.isEmpty()) return
        val pending = pendingEpisode
        val resolved =
            if (pending != null && pending.id == id) {
                pending
            } else {
                val uri =
                    current.localConfiguration
                        ?.uri
                        ?.toString()
                        .orEmpty()
                val title =
                    current.mediaMetadata.title
                        ?.toString()
                        .orEmpty()
                PlayableEpisode(id = id, title = title, mediaUri = uri).also {
                    pendingEpisode = it
                }
            }
        callbacks?.onExternalEpisodeChanged(
            episode = resolved,
            positionSeconds = currentPositionSeconds(),
            durationSeconds = durationSeconds(),
        )
    }

    override fun load(episode: PlayableEpisode) {
        pendingEpisode = episode
        failed = false
        val activeController = controller?.takeIf { it.isConnected } ?: return
        activeController.setMediaItem(episode.toMediaItem())
        activeController.prepare()
    }

    override suspend fun activate(revision: Int) {
        val activeController = ensureController()
        val episode = pendingEpisode
        if (episode != null && activeController.currentMediaItem?.mediaId != "episode:${episode.id}") {
            activeController.setMediaItem(episode.toMediaItem())
            activeController.prepare()
        } else if (activeController.playbackState == Player.STATE_IDLE && episode != null) {
            activeController.prepare()
        }
    }

    override suspend fun deactivate(revision: Int) {
        // Media3's ExoPlayer releases audio focus automatically when paused or stopped.
    }

    override fun play() {
        controller?.takeIf { it.isConnected }?.play()
    }

    override fun pause() {
        controller?.takeIf { it.isConnected }?.pause()
    }

    override fun stop() {
        pendingEpisode = null
        failed = false
        controller?.takeIf { it.isConnected }?.let {
            it.stop()
            it.clearMediaItems()
        }
    }

    override suspend fun seekTo(seconds: Double) {
        val activeController = controller?.takeIf { it.isConnected } ?: return
        val targetMs = (seconds * 1_000.0).roundToLong().coerceAtLeast(0L)
        activeController.seekTo(targetMs)
    }

    override fun currentPositionSeconds(): Double {
        val ms = controller?.takeIf { it.isConnected }?.currentPosition ?: return 0.0
        return if (ms >= 0L) ms / 1_000.0 else 0.0
    }

    override fun durationSeconds(): Double {
        val ms = controller?.takeIf { it.isConnected }?.duration ?: return 0.0
        return if (ms > 0L && ms != C.TIME_UNSET) ms / 1_000.0 else 0.0
    }

    override fun isActivelyPlaying(): Boolean {
        val c = controller?.takeIf { it.isConnected } ?: return false
        return c.isPlaying || (c.playWhenReady && c.playbackState == Player.STATE_BUFFERING)
    }

    override fun hasFailedItem(): Boolean = failed

    override fun release() {
        val existing = controller
        controller = null
        if (existing != null) {
            existing.removeListener(playerListener)
            existing.release()
        }
    }

    private suspend fun ensureController(): MediaController =
        controllerMutex.withLock {
            controller?.let { existing ->
                if (existing.isConnected) {
                    return@withLock existing
                }
                existing.removeListener(playerListener)
                existing.release()
                controller = null
            }
            val appContext = context.applicationContext
            val token =
                SessionToken(
                    appContext,
                    ComponentName(appContext, PodcastPlaybackService::class.java),
                )
            val future =
                MediaController
                    .Builder(appContext, token)
                    .setApplicationLooper(Looper.getMainLooper())
                    .setListener(
                        object : MediaController.Listener {
                            override fun onDisconnected(disconnectedController: MediaController) {
                                if (controller === disconnectedController) {
                                    controller = null
                                }
                            }
                        },
                    ).buildAsync()
            val built =
                try {
                    future.await()
                } catch (t: Throwable) {
                    MediaController.releaseFuture(future)
                    throw t
                }
            built.addListener(playerListener)
            controller = built
            // The session can already hold an episode another controller started. Adopt it unless
            // a different episode was asked for while connecting, which activate() then loads.
            val requested = pendingEpisode
            val current = built.currentMediaItem
            if (requested == null || current?.mediaId == "episode:${requested.id}") {
                syncMediaItemIfNeeded(current)
            }
            built
        }
}

object PodcastPlayerRegistry {
    @Volatile
    private var sharedPlayer: PodcastPlayer? = null

    fun shared(context: Context): PodcastPlayer =
        sharedPlayer ?: synchronized(this) {
            sharedPlayer ?: PodcastPlayer(Media3PlaybackEngine(context.applicationContext)).also {
                sharedPlayer = it
            }
        }

    fun reset(player: PodcastPlayer? = null) {
        val previous: PodcastPlayer?
        synchronized(this) {
            previous = sharedPlayer
            sharedPlayer = player
        }
        if (previous != null && previous !== player) {
            try {
                previous.close()
            } catch (_: Throwable) {
            }
        }
    }
}
