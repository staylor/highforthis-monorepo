package com.highforthis.core.playback

import android.content.ComponentName
import android.content.Context
import android.os.Looper
import androidx.core.net.toUri
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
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
import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.PlayableEpisode
import com.highforthis.core.model.PodcastEpisode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.guava.future
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlin.math.roundToLong

/**
 * Background Media3 service providing Lock Screen / Notification / Bluetooth / Android Auto
 * media playback and podcast episode browsing.
 */
class PodcastPlaybackService : MediaLibraryService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var mediaLibrarySession: MediaLibrarySession? = null

    override fun onCreate() {
        super.onCreate()
        val audioAttributes =
            AudioAttributes
                .Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_SPEECH)
                .build()

        val player =
            ExoPlayer
                .Builder(this)
                .setAudioAttributes(audioAttributes, true)
                .setHandleAudioBecomingNoisy(true)
                .setWakeMode(C.WAKE_MODE_NETWORK)
                .setSeekBackIncrementMs(SKIP_INCREMENT_MS)
                .setSeekForwardIncrementMs(SKIP_INCREMENT_MS)
                .build()

        mediaLibrarySession =
            MediaLibrarySession
                .Builder(this, player, LibraryCallback(serviceScope))
                .build()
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
                                .setTitle("Podcast Episodes")
                                .setIsBrowsable(true)
                                .setIsPlayable(false)
                                .build(),
                        ).build()
                return Futures.immediateFuture(
                    LibraryResult.ofItemList(ImmutableList.of(podcastsTab), params),
                )
            }
            if (parentId != PODCASTS_ID) {
                return Futures.immediateFuture(LibraryResult.ofItemList(ImmutableList.of(), params))
            }
            return scope.future {
                try {
                    val data =
                        HighForThisClient.shared.data(
                            PodcastsQuery(after = Optional.absent(), first = 20),
                            cachePolicy = CachePolicy.CACHE_FIRST,
                        )
                    val items =
                        data.podcasts?.edges.orEmpty().map { edge ->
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
        }

        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>,
        ): ListenableFuture<MutableList<MediaItem>> =
            scope.future {
                mediaItems
                    .map { item ->
                        if (item.localConfiguration != null || !item.mediaId.startsWith(EPISODE_PREFIX)) {
                            item
                        } else {
                            val id = item.mediaId.removePrefix(EPISODE_PREFIX)
                            val podcast =
                                try {
                                    HighForThisClient.shared.data(PodcastQuery(id = id)).podcast
                                } catch (ce: CancellationException) {
                                    throw ce
                                } catch (_: Throwable) {
                                    null
                                }
                            val playable = podcast?.let { PodcastEpisode.playable(it) }
                            if (playable != null) {
                                playable.toMediaItem()
                            } else {
                                item
                            }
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
    }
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
                callbacks?.onPlaybackStateChanged(
                    isPlaying = isPlaying,
                    durationSeconds = durationSeconds(),
                )
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                if (playbackState == Player.STATE_READY) {
                    failed = false
                    syncMediaItemIfNeeded()
                    callbacks?.onPlaybackStateChanged(
                        isPlaying = controller?.isPlaying == true,
                        durationSeconds = durationSeconds(),
                    )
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
            syncMediaItemIfNeeded(built.currentMediaItem)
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
