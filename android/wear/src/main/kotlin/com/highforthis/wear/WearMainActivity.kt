package com.highforthis.wear

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.wear.ui.HighForThisWearRoot
import com.highforthis.wear.ui.HighForThisWearTheme

class WearMainActivity : ComponentActivity() {
    private var pendingDeepLink by mutableStateOf<String?>(null)
    private var deepLinkNonce by mutableIntStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) {
            val fixtureUrl = configureWearLaunchOptions(intent)
            val initialUri = fixtureUrl ?: extractDeepLink(intent)
            if (initialUri != null) {
                pendingDeepLink = initialUri
                deepLinkNonce += 1
            }
        }

        val app = application as WearApplication
        val client = HighForThisClient.shared
        val player = PodcastPlayerRegistry.shared(applicationContext)

        setContent {
            val freshnessGeneration by app.freshnessPolicy.generation.collectAsStateWithLifecycle()
            HighForThisWearTheme {
                HighForThisWearRoot(
                    client = client,
                    player = player,
                    freshnessGeneration = freshnessGeneration,
                    deepLinkUri = pendingDeepLink,
                    deepLinkNonce = deepLinkNonce,
                    onDeepLinkHandled = {
                        pendingDeepLink = null
                    },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val uri = extractDeepLink(intent)
        if (uri != null) {
            pendingDeepLink = uri
            deepLinkNonce += 1
        }
    }

    private fun extractDeepLink(intent: Intent?): String? =
        intent?.getStringExtra(EXTRA_DEEP_LINK_URI)?.takeIf { it.isNotBlank() }
            ?: intent?.dataString?.takeIf { it.isNotBlank() }

    companion object {
        const val EXTRA_DEEP_LINK_URI = "DEEP_LINK_URI"
    }
}
