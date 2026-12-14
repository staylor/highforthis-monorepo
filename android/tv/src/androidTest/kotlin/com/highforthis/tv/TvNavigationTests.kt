package com.highforthis.tv

import android.app.LocaleManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.LocaleList
import android.view.KeyEvent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.requestFocus
import androidx.core.content.edit
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.playback.PodcastPlayerRegistry
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class TvNavigationTests {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    private var scenario: ActivityScenario<TvMainActivity>? = null
    private val device: UiDevice
        get() = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())

    @Before
    fun setUp() {
        forgetLanguage()
    }

    @After
    fun tearDown() {
        scenario?.close()
        scenario = null
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            try {
                val context = ApplicationProvider.getApplicationContext<Context>()
                PodcastPlayerRegistry.shared(context).stop()
            } catch (_: Throwable) {
                // Ignore playback teardown errors in tests.
            }
            UITestFixtures.configure(enabled = false)
        }
        forgetLanguage()
    }

    /** Puts the language back to the device's, wherever a test left it. */
    private fun forgetLanguage() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        UITestFixtures.appKeepsLanguage = false
        context.getSharedPreferences("settings", Context.MODE_PRIVATE).edit(commit = true) { clear() }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.getEmptyLocaleList()
        }
    }

    /** Spanish from the Settings tab, in the tabs' names and in dates, and then the device's English again. */
    private fun chooseSpanishAndTheDevicesLanguageAgain() {
        launch()
        waitForText("November 2025")
        selectTab("settings")
        composeRule.onNodeWithTag("language-system").assertIsSelected()

        focusAndSelect("language-es")
        waitForText("Configuración")
        waitForTag("language-es")
        composeRule.onNodeWithTag("language-es").assertIsSelected()
        selectTab("shows")
        waitForText("noviembre", substring = true, ignoreCase = true)

        selectTab("settings")
        focusAndSelect("language-system")
        waitForText("Settings")
        composeRule.onNodeWithTag("language-system").assertIsSelected()
    }

    private fun launch(fixtureScenario: String = UITestFixtures.SCENARIO_NORMAL) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val intent =
            Intent(context, TvMainActivity::class.java).apply {
                putExtra(EXTRA_UI_TEST_SCENARIO, fixtureScenario)
            }
        scenario = ActivityScenario.launch(intent)
        waitForTag("tv-tab-shows")
    }

    private fun waitForTag(
        tag: String,
        timeoutMs: Long = 10_000L,
    ) {
        composeRule.waitUntil(timeoutMs) {
            composeRule.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun waitForText(
        text: String,
        substring: Boolean = false,
        ignoreCase: Boolean = false,
        timeoutMs: Long = 10_000L,
    ) {
        composeRule.waitUntil(timeoutMs) {
            composeRule
                .onAllNodesWithText(text, substring = substring, ignoreCase = ignoreCase, useUnmergedTree = true)
                .fetchSemanticsNodes()
                .isNotEmpty()
        }
    }

    private fun nodeAllText(tag: String): String {
        val node = composeRule.onAllNodesWithTag(tag).onFirst().fetchSemanticsNode()
        val texts = mutableListOf<String>()

        fun collect(n: androidx.compose.ui.semantics.SemanticsNode) {
            n.config.getOrNull(SemanticsProperties.Text)?.forEach { texts.add(it.text) }
            n.config.getOrNull(SemanticsProperties.ContentDescription)?.forEach { texts.add(it) }
            n.children.forEach(::collect)
        }
        collect(node)
        return texts.joinToString(" ")
    }

    private fun selectTab(tabName: String) {
        val tag = "tv-tab-$tabName"
        waitForTag(tag)
        // First requestFocus enters the TabRow focus group (via focusRestorer onto the currently
        // selected tab); the second moves focus inside TabRow onto the requested tab.
        composeRule.onNodeWithTag(tag).requestFocus()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag(tag).requestFocus()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag(tag).performClick()
        composeRule.waitForIdle()
    }

    private fun tryScrollToTag(tag: String) {
        try {
            composeRule
                .onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
                .onFirst()
                .performScrollToNode(hasTestTag(tag))
        } catch (_: Throwable) {
            // Target may lie outside a scrollable list or still be loading.
        }
    }

    private fun focusAndSelect(tag: String) {
        if (composeRule.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isEmpty()) {
            tryScrollToTag(tag)
        }
        waitForTag(tag)
        tryScrollToTag(tag)
        val node = composeRule.onAllNodesWithTag(tag).onFirst()
        node.requestFocus()
        composeRule.waitUntil(5_000L) {
            composeRule
                .onAllNodesWithTag(tag)
                .fetchSemanticsNodes()
                .firstOrNull()
                ?.config
                ?.getOrNull(SemanticsProperties.Focused) == true
        }
        composeRule.waitForIdle()
        device.pressDPadCenter()
        composeRule.waitForIdle()
    }

    @Test
    fun settingsChooseTheLanguage() {
        chooseSpanishAndTheDevicesLanguageAgain()
    }

    @Test
    fun settingsChooseTheLanguageWhereTheAppKeepsIt() {
        // As before Android 13, which doesn't keep an app's language for it
        UITestFixtures.appKeepsLanguage = true
        chooseSpanishAndTheDevicesLanguageAgain()
    }

    @Test
    fun showArtistAndVenueNavigationExcludesWebLinks() {
        launch()
        // Videos tab is excluded on Android TV
        assertTrue(composeRule.onAllNodesWithTag("tv-tab-videos").fetchSemanticsNodes().isEmpty())

        selectTab("history")
        waitForTag("year-filter")
        waitForTag("show-show-2025-0")
        focusAndSelect("show-show-2025-0")

        waitForTag("artist-sample-artist")
        // External ticket/website links are excluded on TV
        assertTrue(composeRule.onAllNodesWithTag("event-website").fetchSemanticsNodes().isEmpty())
        focusAndSelect("artist-sample-artist")

        waitForText("Recommended Shows", ignoreCase = true)
        assertTrue(composeRule.onAllNodesWithText("Artist Website").fetchSemanticsNodes().isEmpty())
        val artistShow = nodeAllText("show-show-2025-0")
        assertTrue("Expected Sample Hall in $artistShow", artistShow.contains("Sample Hall"))

        device.pressBack()
        waitForTag("venue-sample-hall")
        focusAndSelect("venue-sample-hall")

        waitForText("123 Music Street")
        waitForTag("venue-map")
        composeRule.onNodeWithText("© OpenStreetMap contributors", substring = true, useUnmergedTree = true).assertIsDisplayed()
        composeRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
            .performScrollToNode(hasTestTag("show-show-2025-0"))
        val venueShow = nodeAllText("show-show-2025-0")
        assertFalse("Unexpected Sample Hall in $venueShow", venueShow.contains("Sample Hall"))
    }

    @Test
    fun statsLinkToArtistsAndVenues() {
        launch()
        selectTab("stats")
        waitForTag("stats-sample-artist")
        focusAndSelect("stats-sample-artist")
        waitForText("Recommended Shows", ignoreCase = true)

        device.pressBack()
        waitForTag("tv-tab-stats")
        focusAndSelect("stats-venues-btn")
        waitForTag("stats-sample-hall")
        focusAndSelect("stats-sample-hall")
        waitForText("123 Music Street")

        device.pressBack()
        waitForText("Most Visited", ignoreCase = true)
    }

    @Test
    fun emptyYearKeepsFilterWithoutAllYears() {
        launch(UITestFixtures.SCENARIO_EMPTY_YEAR)
        selectTab("history")
        waitForTag("year-filter")
        waitForTag("show-show-2025-0")
        focusAndSelect("year-filter")

        waitForTag("year-option-2019")
        assertTrue(composeRule.onAllNodesWithText("All Years").fetchSemanticsNodes().isEmpty())
        focusAndSelect("year-option-2019")

        waitForText("No shows.")
        focusAndSelect("year-filter")
        waitForTag("year-option-2025")
        focusAndSelect("year-option-2025")
        waitForTag("show-show-2025-0")
    }

    @Test
    fun historyLoadsAllPages() {
        launch()
        selectTab("history")
        waitForTag("year-filter")
        waitForTag("show-show-2025-0")
        val listNode = composeRule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
        listNode.performScrollToNode(hasTestTag("load-more"))
        focusAndSelect("load-more")
        waitForTag("show-show-2025-3")
        listNode.performScrollToNode(hasTestTag("load-more"))
        focusAndSelect("load-more")
        waitForTag("show-show-2025-4")
        composeRule.waitUntil(5_000L) {
            composeRule.onAllNodesWithTag("load-more").fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun playbackAddsNowPlayingAndHardwareRemoteControlsIt() {
        launch()
        assertTrue(composeRule.onAllNodesWithTag("tv-tab-now_playing").fetchSemanticsNodes().isEmpty())

        selectTab("podcast")
        waitForTag("podcast-podcast-0")
        focusAndSelect("podcast-podcast-0")

        waitForTag("episode-play-pause")
        focusAndSelect("episode-play-pause")
        composeRule.waitUntil(10_000L) {
            composeRule
                .onAllNodesWithTag("episode-play-pause")
                .fetchSemanticsNodes()
                .firstOrNull()
                ?.config
                ?.getOrNull(SemanticsProperties.ContentDescription)
                ?.contains("Pause") == true
        }

        // Hardware Play/Pause remote key toggles playback globally
        device.pressKeyCode(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
        composeRule.waitUntil(5_000L) {
            composeRule
                .onAllNodesWithTag("episode-play-pause")
                .fetchSemanticsNodes()
                .firstOrNull()
                ?.config
                ?.getOrNull(SemanticsProperties.ContentDescription)
                ?.contains("Play") == true
        }
        device.pressKeyCode(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
        composeRule.waitUntil(5_000L) {
            composeRule
                .onAllNodesWithTag("episode-play-pause")
                .fetchSemanticsNodes()
                .firstOrNull()
                ?.config
                ?.getOrNull(SemanticsProperties.ContentDescription)
                ?.contains("Pause") == true
        }

        // Return to top tabs: Now Playing is now available as the last tab
        device.pressBack()
        waitForTag("tv-tab-now_playing")
        selectTab("now_playing")

        waitForTag("stop-playback")
        focusAndSelect("stop-playback")
        composeRule.waitUntil(10_000L) {
            composeRule.onAllNodesWithTag("tv-tab-now_playing").fetchSemanticsNodes().isEmpty()
        }
        waitForTag("podcast-podcast-0")
    }

    @Test
    fun episodeWithoutAudioHasNoPlayButton() {
        launch()
        selectTab("podcast")
        waitForTag("podcast-podcast-1")
        focusAndSelect("podcast-podcast-1")
        waitForText("Audio is unavailable for this episode.")
        assertTrue(composeRule.onAllNodesWithTag("episode-play-pause").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun postsAndAlbumPostsFocusBlocksWithDpad() {
        launch()
        selectTab("posts")
        waitForTag("post-post-1")
        focusAndSelect("post-post-1")

        waitForTag("post-block-0")
        composeRule.onNodeWithTag("post-block-0").requestFocus()
        composeRule.onNodeWithTag("post-block-0").assertIsFocused()
        assertTrue(nodeAllText("post-block-0").contains("Side Two"))
        // No external Apple Music link on TV
        assertTrue(composeRule.onAllNodesWithText("Listen on Apple Music").fetchSemanticsNodes().isEmpty())

        device.pressDPadDown()
        composeRule.waitForIdle()
        waitForTag("post-block-1")
        composeRule.onNodeWithTag("post-block-1").assertIsFocused()

        device.pressBack()
        waitForTag("post-post-0")
        focusAndSelect("post-post-0")

        val listNode = composeRule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
        listNode.performScrollToNode(hasText("side A\nside B"))
        composeRule.onNodeWithText("side A\nside B").assertIsDisplayed()
        listNode.performScrollToNode(hasText("2. The encore", substring = true))
        listNode.performScrollToNode(hasText("Original pressing", substring = true))
        listNode.performScrollToNode(hasText("Tape", substring = true))
    }
}
