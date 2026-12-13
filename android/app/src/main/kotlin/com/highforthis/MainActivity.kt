package com.highforthis

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.ui.HighForThisRoot
import com.highforthis.ui.theme.HighForThisTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val forcedDark = configureLaunchOptions(intent, isInitialLaunch = savedInstanceState == null)
        val app = application as HighForThisApplication
        val client = HighForThisClient.shared
        val player = PodcastPlayerRegistry.shared(applicationContext)

        setContent {
            val darkTheme = forcedDark ?: isSystemInDarkTheme()
            val freshnessGeneration by app.freshnessPolicy.generation.collectAsStateWithLifecycle()
            HighForThisTheme(darkTheme = darkTheme) {
                HighForThisRoot(
                    client = client,
                    player = player,
                    freshnessGeneration = freshnessGeneration,
                )
            }
        }
    }
}
