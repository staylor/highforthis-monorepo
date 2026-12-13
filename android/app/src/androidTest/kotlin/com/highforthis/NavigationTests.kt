package com.highforthis

import android.content.Intent
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.playback.PodcastPlayerRegistry
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NavigationTests {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    private var scenario: ActivityScenario<MainActivity>? = null

    @After
    fun tearDown() {
        scenario?.close()
        scenario = null
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            try {
                val context = ApplicationProvider.getApplicationContext<android.content.Context>()
                PodcastPlayerRegistry.shared(context).stop()
            } catch (_: Throwable) {
                // Ignore playback cleanup errors in tests.
            }
            UITestFixtures.configure(enabled = false)
        }
    }

    private fun launch(
        fixtureScenario: String = UITestFixtures.SCENARIO_NORMAL,
        dark: Boolean = false,
    ) {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val intent =
            Intent(context, MainActivity::class.java).apply {
                putExtra(EXTRA_UI_TEST_SCENARIO, fixtureScenario)
                putExtra(EXTRA_UI_TEST_DARK, dark)
            }
        scenario = ActivityScenario.launch(intent)
        composeRule.waitForIdle()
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

    private fun openStats() {
        val hasStatsTab = composeRule.onAllNodesWithTag("tab-stats").fetchSemanticsNodes().isNotEmpty()
        if (hasStatsTab) {
            composeRule.onNodeWithTag("tab-stats").performClick()
        } else {
            composeRule.onNodeWithTag("tab-history").performClick()
            waitForTag("show-stats")
            composeRule.onNodeWithTag("show-stats").performClick()
        }
        waitForTag("stats-subject")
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

    @Test
    fun showArtistAndVenueNavigation() {
        launch()
        composeRule.onNodeWithTag("tab-history").performClick()
        waitForText("November 2025")
        waitForTag("show-show-2025-0")
        composeRule.onNodeWithTag("show-show-2025-0").performClick()

        waitForTag("event-website")
        composeRule.onNodeWithTag("artist-sample-artist").performClick()

        waitForText("Recommended Shows", ignoreCase = true)
        waitForTag("show-show-2025-0")
        val artistShowText = nodeAllText("show-show-2025-0")
        assertTrue("Expected Sample Hall in $artistShowText", artistShowText.contains("Sample Hall"))
        assertFalse("Unexpected Evening Set in $artistShowText", artistShowText.contains("Evening Set"))

        composeRule.onNodeWithTag("back-button").performClick()
        waitForTag("venue-sample-hall")
        composeRule.onNodeWithTag("venue-sample-hall").performClick()

        waitForTag("venue-map")
        composeRule.onNodeWithText("© OpenStreetMap contributors").assertIsDisplayed().assertHasClickAction()
        composeRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
            .performScrollToNode(hasTestTag("show-show-2025-0"))
        val venueShowText = nodeAllText("show-show-2025-0")
        assertTrue("Expected Evening Set in $venueShowText", venueShowText.contains("Evening Set"))
        assertFalse("Unexpected Sample Hall in $venueShowText", venueShowText.contains("Sample Hall"))
    }

    @Test
    fun artistsHistorySaysWhoseItIs() {
        launch()
        composeRule.onNodeWithTag("tab-history").performClick()
        waitForTag("show-show-2025-0")
        composeRule.onNodeWithTag("show-show-2025-0").performClick()
        waitForTag("artist-sample-artist")
        composeRule.onNodeWithTag("artist-sample-artist").performClick()

        waitForText("Attended", ignoreCase = true)
        composeRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
            .performScrollToNode(hasTestTag("view-all-history"))
        composeRule.onNodeWithTag("view-all-history").performClick()

        waitForText("Sample Artist", ignoreCase = true)
        waitForText("Show History", ignoreCase = true)
        waitForTag("show-show-2025-0")
    }

    @Test
    fun statsRankArtistsAndVenuesAndLinkToThem() {
        launch()
        openStats()
        waitForText("Most Seen", ignoreCase = true)
        composeRule.onNodeWithTag("stats-artist-24").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithTag("stats-sample-artist").performScrollTo().performClick()

        waitForText("Recommended Shows", ignoreCase = true)
        composeRule.onNodeWithTag("back-button").performClick()

        waitForTag("stats-subject")
        composeRule.onNodeWithText("Venues").performScrollTo().performClick()
        waitForText("Most Visited", ignoreCase = true)
        composeRule.onNodeWithTag("stats-sample-hall").performScrollTo().performClick()
        waitForTag("venue-map")
        composeRule.onNodeWithTag("back-button").performClick()
        waitForText("Most Visited", ignoreCase = true)
    }

    @Test
    fun historyCanLoadEveryPage() {
        launch()
        composeRule.onNodeWithTag("tab-history").performClick()
        waitForTag("load-more")
        composeRule.onNodeWithTag("load-more").performClick()
        waitForTag("show-show-2025-3")
        composeRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
            .performScrollToNode(hasTestTag("load-more"))
        composeRule.onNodeWithTag("load-more").performClick()
        waitForTag("show-show-2025-4")
        composeRule.waitUntil(5_000L) {
            composeRule.onAllNodesWithTag("load-more").fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun emptyYearKeepsFilterAndCanReturnToMostRecentYear() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_EMPTY_YEAR)
        composeRule.onNodeWithTag("tab-history").performClick()
        waitForTag("show-show-2025-0")
        composeRule.onNodeWithTag("year-filter").performClick()

        assertTrue(composeRule.onAllNodesWithText("All Years").fetchSemanticsNodes().isEmpty())
        composeRule.onNodeWithText("2019").performClick()

        waitForText("No shows.")
        composeRule.onNodeWithTag("year-filter").assertIsDisplayed()
        composeRule.onNodeWithTag("year-filter").performClick()
        composeRule.onNodeWithText("2025").performClick()
        waitForTag("show-show-2025-0")
    }

    @Test
    fun networkFailureCanRetry() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_FAIL_ONCE)
        waitForTag("retry-load")
        composeRule.onNodeWithTag("retry-load").performClick()
        waitForTag("show-show-2025-0")
        assertTrue(composeRule.onAllNodesWithTag("retry-load").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun playerStaysAvailableAcrossTabsAndCanBeStopped() {
        launch()
        composeRule.onNodeWithTag("tab-podcast").performClick()
        waitForTag("podcast-podcast-0")
        composeRule.onNodeWithTag("podcast-podcast-0").performClick()

        waitForTag("episode-play-pause")
        composeRule.onNodeWithTag("episode-play-pause").performClick()
        waitForTag("player-play-pause")

        composeRule.onNodeWithTag("tab-videos").performClick()
        waitForTag("video-video-0")
        composeRule.onNodeWithTag("player-play-pause").assertContentDescriptionEquals("Pause")
        composeRule.onNodeWithTag("player-play-pause").performClick()
        composeRule.onNodeWithTag("player-play-pause").assertContentDescriptionEquals("Play")

        composeRule.onNodeWithTag("open-player").performClick()
        waitForTag("stop-playback")
        composeRule.onNodeWithTag("stop-playback").performClick()

        composeRule.waitUntil(10_000L) {
            composeRule.onAllNodesWithTag("player-play-pause").fetchSemanticsNodes().isEmpty()
        }
        composeRule.onNodeWithTag("video-video-0").assertIsDisplayed()
    }

    @Test
    fun episodeWithoutAudioHasNoPlayButton() {
        launch()
        composeRule.onNodeWithTag("tab-podcast").performClick()
        waitForTag("podcast-podcast-1")
        composeRule.onNodeWithTag("podcast-podcast-1").performClick()

        waitForText("Audio is unavailable for this episode.")
        assertTrue(composeRule.onAllNodesWithTag("episode-play-pause").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun playbackFailureIsVisible() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_BROKEN_AUDIO)
        composeRule.onNodeWithTag("tab-podcast").performClick()
        waitForTag("podcast-podcast-0")
        composeRule.onNodeWithTag("podcast-podcast-0").performClick()

        waitForTag("episode-play-pause")
        composeRule.onNodeWithTag("episode-play-pause").performClick()
        waitForTag("playback-error", timeoutMs = 15_000L)
        composeRule.onNodeWithTag("episode-play-pause").assertContentDescriptionEquals("Play")
    }

    @Test
    fun postsRenderAlbumAndFormattedBlocks() {
        launch(dark = true)
        composeRule.onNodeWithTag("tab-posts").performClick()
        waitForTag("post-post-1")
        composeRule.onNodeWithTag("post-post-1").performClick()

        waitForText("The Quartet \u2013 Side Two")
        composeRule
            .onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
            .performScrollToNode(hasText("Listen on Apple Music"))
        composeRule.onNodeWithText("Listen on Apple Music").assertIsDisplayed()

        composeRule.onNodeWithTag("back-button").performClick()
        waitForTag("post-post-0")
        composeRule.onNodeWithTag("post-post-0").performClick()

        waitForText("A second listen")
        val listNode = composeRule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
        listNode.performScrollToNode(hasText("Music brings people together."))
        listNode.performScrollToNode(hasText("side A\nside B"))
        listNode.performScrollToNode(hasText("2. The encore", substring = true))
        listNode.performScrollToNode(hasText("Original pressing", substring = true))
        listNode.performScrollToNode(hasText("Tape", substring = true))
    }
}
