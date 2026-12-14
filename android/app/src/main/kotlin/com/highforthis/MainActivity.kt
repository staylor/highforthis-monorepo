package com.highforthis

import android.content.Context
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.core.settings.AppLanguage
import com.highforthis.ui.HighForThisRoot
import com.highforthis.ui.theme.Appearance
import com.highforthis.ui.theme.HighForThisTheme

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLanguage.attach(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val forcedDark = configureLaunchOptions(intent, isInitialLaunch = savedInstanceState == null)
        val app = application as HighForThisApplication
        val client = HighForThisClient.shared
        val player = PodcastPlayerRegistry.shared(applicationContext)

        setContent {
            val appearance by app.appearance.chosen.collectAsStateWithLifecycle()
            val darkTheme =
                forcedDark ?: when (appearance) {
                    Appearance.SYSTEM -> isSystemInDarkTheme()
                    Appearance.LIGHT -> false
                    Appearance.DARK -> true
                }
            // The system bars' icons are light or dark as the app is, which needn't be as the device is. The
            // scrims are the ones enableEdgeToEdge() draws behind a three-button navigation bar.
            LaunchedEffect(darkTheme) {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { darkTheme },
                    navigationBarStyle =
                        SystemBarStyle.auto(
                            lightScrim = Color.argb(0xe6, 0xFF, 0xFF, 0xFF),
                            darkScrim = Color.argb(0x80, 0x1b, 0x1b, 0x1b),
                        ) { darkTheme },
                )
            }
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
