package com.highforthis

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.KeyEvent
import android.view.KeyboardShortcutGroup
import android.view.Menu
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.WebDeepLink
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.core.settings.AppLanguage
import com.highforthis.ui.DeepLinkRequest
import com.highforthis.ui.HighForThisRoot
import com.highforthis.ui.KeyboardCommand
import com.highforthis.ui.TopTab
import com.highforthis.ui.WideLayoutMinWidth
import com.highforthis.ui.keyboardCommand
import com.highforthis.ui.keyboardShortcutGroup
import com.highforthis.ui.theme.Appearance
import com.highforthis.ui.theme.HighForThisTheme
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private var nextDeepLinkId = 1L
    private val deepLinkState = mutableStateOf<DeepLinkRequest?>(null)
    private val keyboardNavigation = MutableSharedFlow<KeyboardCommand.Navigation>(extraBufferCapacity = 1)

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(AppLanguage.attach(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        nextDeepLinkId = savedInstanceState?.getLong(STATE_NEXT_DEEP_LINK_ID, 1L) ?: 1L
        val forcedDark = configureLaunchOptions(intent, isInitialLaunch = savedInstanceState == null)
        if (savedInstanceState == null) {
            enqueueDeepLink(intent)
        }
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
            val tabsAtBottom = LocalWindowInfo.current.containerDpSize.width < WideLayoutMinWidth
            // The system bars' icons are light or dark as the app is, which needn't be as the device is. The
            // scrims are the ones enableEdgeToEdge() draws behind a three-button navigation bar. The tab bar's
            // own color is behind those buttons where it's at the bottom, and a scrim would only cut it off.
            LaunchedEffect(darkTheme, tabsAtBottom) {
                enableEdgeToEdge(
                    statusBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { darkTheme },
                    navigationBarStyle =
                        when {
                            !tabsAtBottom -> {
                                SystemBarStyle.auto(
                                    lightScrim = Color.argb(0xe6, 0xFF, 0xFF, 0xFF),
                                    darkScrim = Color.argb(0x80, 0x1b, 0x1b, 0x1b),
                                ) { darkTheme }
                            }

                            darkTheme -> {
                                SystemBarStyle.dark(Color.TRANSPARENT)
                            }

                            else -> {
                                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                            }
                        },
                )
            }
            val freshnessGeneration by app.freshnessPolicy.generation.collectAsStateWithLifecycle()
            val deepLink = deepLinkState.value
            HighForThisTheme(darkTheme = darkTheme) {
                HighForThisRoot(
                    client = client,
                    player = player,
                    freshnessGeneration = freshnessGeneration,
                    deepLink = deepLink,
                    onDeepLinkHandled = { handledId ->
                        if (deepLinkState.value?.id == handledId) {
                            deepLinkState.value = null
                        }
                    },
                    keyboardNavigation = keyboardNavigation,
                )
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putLong(STATE_NEXT_DEEP_LINK_ID, nextDeepLinkId)
    }

    override fun onKeyDown(
        keyCode: Int,
        event: KeyEvent,
    ): Boolean {
        when (val command = keyboardCommand(this, event)) {
            is KeyboardCommand.Navigation -> {
                keyboardNavigation.tryEmit(command)
            }

            KeyboardCommand.Refresh -> {
                val app = application as HighForThisApplication
                lifecycleScope.launch { app.freshnessPolicy.refresh() }
            }

            null -> {
                return super.onKeyDown(keyCode, event)
            }
        }
        return true
    }

    override fun onProvideKeyboardShortcuts(
        data: MutableList<KeyboardShortcutGroup>,
        menu: Menu?,
        deviceId: Int,
    ) {
        super.onProvideKeyboardShortcuts(data, menu, deviceId)
        data.add(keyboardShortcutGroup(this))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        configureLaunchOptions(intent, isInitialLaunch = false)
        enqueueDeepLink(intent)
    }

    private fun enqueueDeepLink(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val destination = WebDeepLink.parse(intent.dataString) ?: return
        deepLinkState.value = DeepLinkRequest(id = nextDeepLinkId++, destination = destination)
    }

    private companion object {
        const val STATE_NEXT_DEEP_LINK_ID = "next_deep_link_id"
    }
}
