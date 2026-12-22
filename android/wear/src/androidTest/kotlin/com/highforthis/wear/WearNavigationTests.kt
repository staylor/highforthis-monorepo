package com.highforthis.wear

import android.content.Context
import android.content.Intent
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.printToString
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.swipeUp
import androidx.core.net.toUri
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import com.highforthis.core.R
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.wear.ui.WearColors
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class WearNavigationTests {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    private var scenario: ActivityScenario<WearMainActivity>? = null
    private val device: UiDevice
        get() = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())

    @After
    fun tearDown() {
        scenario?.close()
        scenario = null
        val context = ApplicationProvider.getApplicationContext<Context>()
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            try {
                PodcastPlayerRegistry.shared(context).stop()
            } catch (_: Throwable) {
                // Ignore playback teardown errors in tests.
            }
            UITestFixtures.configure(enabled = false)
        }
    }

    private fun launch(
        fixtureScenario: String = UITestFixtures.SCENARIO_NORMAL,
        widgetUrl: String? = null,
    ) {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val intent =
            Intent(context, WearMainActivity::class.java).apply {
                putExtra(WearLaunchOptions.EXTRA_UI_TEST_SCENARIO, fixtureScenario)
                if (widgetUrl != null) {
                    putExtra(WearLaunchOptions.EXTRA_UI_TEST_WIDGET_URL, widgetUrl)
                }
            }
        val launched = ActivityScenario.launch<WearMainActivity>(intent)
        scenario = launched
        composeRule.waitUntil(10_000L) {
            var focused = false
            launched.onActivity { activity ->
                focused = activity.hasWindowFocus()
            }
            focused
        }
        composeRule.waitForIdle()
    }

    private fun waitForTag(
        tag: String,
        timeoutMs: Long = 10_000L,
    ) {
        val deadline = System.nanoTime() + timeoutMs * 1_000_000L
        while (true) {
            if (composeRule.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()) {
                return
            }
            tryScrollToTag(tag)
            if (composeRule.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isNotEmpty()) {
                return
            }
            if (System.nanoTime() >= deadline) {
                break
            }
            composeRule.waitForIdle()
            Thread.sleep(50L)
        }
        if (composeRule.onAllNodesWithTag(tag, useUnmergedTree = true).fetchSemanticsNodes().isEmpty()) {
            val dump =
                try {
                    composeRule.onRoot(useUnmergedTree = true).printToString()
                } catch (t: Throwable) {
                    "Could not dump semantics: ${t.message}"
                }
            throw AssertionError("Timed out waiting for tag '$tag'. Semantics tree:\n$dump")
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

    private fun tryScrollToTag(tag: String) {
        try {
            composeRule
                .onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
                .onFirst()
                .performScrollToNode(hasTestTag(tag))
        } catch (_: Throwable) {
            // Node may already be mounted outside a scrollable container or still loading.
        }
    }

    private fun scrollAndClick(tag: String) {
        waitForTag(tag)
        tryScrollToTag(tag)
        composeRule.onAllNodesWithTag(tag, useUnmergedTree = true).onFirst().performClick()
        composeRule.waitForIdle()
    }

    @Test
    fun showOpensVenueAndMapsAction() {
        launch()
        scrollAndClick("watch-shows")
        scrollAndClick("show-show-2025-0")
        scrollAndClick("venue-sample-hall")
        waitForTag("venue-map")
    }

    @Test
    fun episodeOffersPlayback() {
        launch()
        scrollAndClick("watch-podcasts")
        scrollAndClick("podcast-podcast-0")
        scrollAndClick("episode-play-pause")

        composeRule.waitUntil(10_000L) {
            composeRule
                .onAllNodesWithTag("episode-play-pause")
                .fetchSemanticsNodes()
                .firstOrNull()
                ?.config
                ?.getOrNull(SemanticsProperties.ContentDescription)
                ?.contains("Pause") == true
        }

        scrollAndClick("episode-play-pause")
        composeRule.waitUntil(5_000L) {
            composeRule
                .onAllNodesWithTag("episode-play-pause")
                .fetchSemanticsNodes()
                .firstOrNull()
                ?.config
                ?.getOrNull(SemanticsProperties.ContentDescription)
                ?.contains("Play") == true
        }

        device.pressBack()
        waitForTag("podcast-podcast-0")
        device.pressBack()
        waitForTag("watch-now-playing")

        scrollAndClick("watch-now-playing")
        scrollAndClick("stop-playback")

        waitForTag("watch-shows")
        assertTrue(composeRule.onAllNodesWithTag("watch-now-playing").fetchSemanticsNodes().isEmpty())
    }

    /** How much of the playback bar is drawn as played, from the pixels across its middle. */
    private fun playedPartOfPlaybackBar(): Float {
        val bar = composeRule.onNodeWithTag("playback-position").captureToImage().toPixelMap()
        val played = (0 until bar.width).count { x -> bar[x, bar.height / 2] == WearColors.Accent }
        return played.toFloat() / bar.width
    }

    @Test
    fun playbackBarMovesWithTheEpisode() {
        launch()
        scrollAndClick("watch-podcasts")
        scrollAndClick("podcast-podcast-0")
        scrollAndClick("episode-play-pause")
        waitForTag("playback-position")
        tryScrollToTag("playback-position")
        composeRule.waitForIdle()
        assertTrue(playedPartOfPlaybackBar() < 0.2f)

        // The episode is two minutes long
        val forward = ApplicationProvider.getApplicationContext<Context>().getString(R.string.skip_forward)
        repeat(4) {
            composeRule.onNodeWithContentDescription(forward).performClick()
        }
        composeRule.waitForIdle()

        val position =
            composeRule
                .onNodeWithTag("playback-position")
                .fetchSemanticsNode()
                .config[SemanticsProperties.ProgressBarRangeInfo]
        assertTrue("TalkBack hears ${position.current}", position.current in 0.45f..0.7f)
        val played = playedPartOfPlaybackBar()
        assertTrue("The bar is drawn as $played played", played in 0.45f..0.7f)
    }

    @Test
    fun complicationLinkOpensShowAboveUpcomingList() {
        launch(widgetUrl = "highforthis://shows?id=show-2025-0&title=Evening%20Set%201")
        waitForTag("artist-sample-artist")
        device.pressBack()
        waitForTag("show-show-2025-0")
    }

    @Test
    fun activeSessionDeepLinkReplacesStackAboveUpcomingList() {
        launch()
        scrollAndClick("watch-history")
        scrollAndClick("year-filter")
        waitForTag("year-option-2019")

        val uri = "highforthis://shows?id=show-2025-0&title=Evening%20Set%201"
        val context = ApplicationProvider.getApplicationContext<Context>()
        val deepLinkIntent =
            Intent(Intent.ACTION_VIEW, uri.toUri(), context, WearMainActivity::class.java).apply {
                putExtra(WearMainActivity.EXTRA_DEEP_LINK_URI, uri)
            }
        scenario?.onActivity { activity ->
            InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(activity, deepLinkIntent)
        }
        composeRule.waitForIdle()

        waitForTag("artist-sample-artist")
        composeRule.onRoot().performTouchInput { swipeRight() }
        waitForTag("show-show-2025-0")
    }

    @Test
    fun historyCanChangeYear() {
        launch()
        scrollAndClick("watch-history")
        scrollAndClick("year-filter")
        scrollAndClick("year-option-2019")
        waitForTag("show-show-2019-0")
    }

    @Test
    fun swipingBackFromTheYearsReturnsToHistory() {
        launch()
        scrollAndClick("watch-history")
        scrollAndClick("year-filter")
        waitForTag("year-option-2019")

        composeRule.onRoot().performTouchInput { swipeRight() }
        waitForTag("year-filter")
        assertTrue(composeRule.onAllNodesWithTag("year-option-2019").fetchSemanticsNodes().isEmpty())

        composeRule.onRoot().performTouchInput { swipeRight() }
        waitForTag("watch-history")
    }

    @Test
    fun postsOpenTheReader() {
        launch()
        scrollAndClick("watch-posts")
        scrollAndClick("post-post-0")
        waitForText("A second listen")
    }

    private fun boundsOf(tag: String): Rect = composeRule.onNodeWithTag(tag).fetchSemanticsNode().boundsInRoot

    /** The clock covers the top of the screen, which is also where a round one is narrow. */
    private fun assertStartsBelowTheClock(tag: String) {
        waitForTag(tag)
        val top =
            boundsOf(tag).top /
                composeRule
                    .onRoot()
                    .fetchSemanticsNode()
                    .size.height
        assertTrue("$tag starts $top of the way down", top >= 0.125f)
    }

    /** A line of text is wider than a round screen is in its last fifth. */
    private fun assertEndsAboveTheRoundEdge(tag: String) {
        waitForTag(tag)
        repeat(3) {
            composeRule.onRoot().performTouchInput { swipeUp() }
            composeRule.waitForIdle()
        }
        val bottom =
            boundsOf(tag).bottom /
                composeRule
                    .onRoot()
                    .fetchSemanticsNode()
                    .size.height
        assertTrue("$tag ends $bottom of the way down", bottom <= 0.775f)
    }

    @Test
    fun postKeepsClearOfTheRoundEdge() {
        launch()
        scrollAndClick("watch-posts")
        scrollAndClick("post-post-0")
        assertStartsBelowTheClock("detail-header")
        assertEndsAboveTheRoundEdge("post-block-6")
    }

    @Test
    fun episodeKeepsClearOfTheRoundEdge() {
        launch()
        scrollAndClick("watch-podcasts")
        scrollAndClick("podcast-podcast-0")
        assertStartsBelowTheClock("detail-header")
        scrollAndClick("episode-play-pause")
        waitForTag("playback-position")
        assertEndsAboveTheRoundEdge("episode-description")
    }

    @Test
    fun showKeepsClearOfTheClock() {
        launch()
        scrollAndClick("watch-shows")
        scrollAndClick("show-show-2025-0")
        assertStartsBelowTheClock("detail-header")
    }

    @Test
    fun failureKeepsClearOfTheClock() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_GRAPHQL_ERROR)
        scrollAndClick("watch-shows")
        assertStartsBelowTheClock("failed-header")
    }

    @Test
    fun aRefreshThatFailsSaysSoAboveTheRows() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_FAIL_REFRESH_ONCE)
        scrollAndClick("watch-shows")
        waitForTag("show-show-2025-0")
        // What the app does when it comes back after a while.
        runBlocking { ApplicationProvider.getApplicationContext<WearApplication>().freshnessPolicy.refresh() }
        assertStartsBelowTheClock("retry-inline")
        val month = composeRule.onNodeWithContentDescription("November 2025").fetchSemanticsNode().boundsInRoot
        assertTrue(boundsOf("retry-inline").bottom <= month.top)
        waitForTag("show-show-2025-0")

        scrollAndClick("retry-inline")
        waitForTag("load-more")
        assertTrue(composeRule.onAllNodesWithTag("retry-inline").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun aPageThatFailsIsTriedAgainFromTheSameButton() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_FAIL_NEXT_PAGE_ONCE)
        scrollAndClick("watch-shows")
        scrollAndClick("load-more")
        waitForText("Try Again")
        scrollAndClick("load-more")
        waitForTag("show-show-2025-2")
    }

    @Test
    fun statsOpenAnArtist() {
        launch()
        scrollAndClick("watch-stats")
        scrollAndClick("stats-sample-artist")
        waitForText("Sample Artist")
    }
}
