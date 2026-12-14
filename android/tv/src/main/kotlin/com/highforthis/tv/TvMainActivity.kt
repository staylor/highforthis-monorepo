package com.highforthis.tv

import android.content.Context
import android.os.Bundle
import android.view.KeyEvent
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.playback.PodcastPlayer
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.core.settings.AppLanguage
import com.highforthis.tv.ui.HighForThisTvRoot
import com.highforthis.tv.ui.HighForThisTvTheme

class TvMainActivity : ComponentActivity() {
    private lateinit var player: PodcastPlayer

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLanguage.attach(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        configureTvLaunchOptions(intent, isInitialLaunch = savedInstanceState == null)

        val app = application as TvApplication
        val client = HighForThisClient.shared
        player = PodcastPlayerRegistry.shared(applicationContext)

        setContent {
            val freshnessGeneration by app.freshnessPolicy.generation.collectAsStateWithLifecycle()
            HighForThisTvTheme {
                HighForThisTvRoot(
                    client = client,
                    player = player,
                    freshnessGeneration = freshnessGeneration,
                )
            }
        }
    }

    /**
     * Hardware remote media keys control podcast playback from any screen, matching Apple TV.
     */
    override fun onKeyDown(
        keyCode: Int,
        event: KeyEvent?,
    ): Boolean {
        if (::player.isInitialized && player.currentEpisode != null) {
            when (keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> {
                    if (event == null || event.repeatCount == 0) {
                        player.togglePlayback()
                    }
                    return true
                }

                KeyEvent.KEYCODE_MEDIA_PLAY -> {
                    if (event == null || event.repeatCount == 0) {
                        player.play()
                    }
                    return true
                }

                KeyEvent.KEYCODE_MEDIA_PAUSE -> {
                    if (event == null || event.repeatCount == 0) {
                        player.pause()
                    }
                    return true
                }

                KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> {
                    player.skip(PodcastPlayer.SKIP_INTERVAL_SECONDS)
                    return true
                }

                KeyEvent.KEYCODE_MEDIA_REWIND -> {
                    player.skip(-PodcastPlayer.SKIP_INTERVAL_SECONDS)
                    return true
                }

                KeyEvent.KEYCODE_MEDIA_STOP -> {
                    if (event == null || event.repeatCount == 0) {
                        player.stop()
                    }
                    return true
                }
            }
        }
        return super.onKeyDown(keyCode, event)
    }
}
