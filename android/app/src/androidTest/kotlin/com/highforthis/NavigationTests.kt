package com.highforthis

import android.app.LocaleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.KeyEvent
import android.view.KeyboardShortcutGroup
import androidx.activity.compose.setContent
import androidx.annotation.OptIn
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertHasClickAction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.accessibility.enableAccessibilityChecks
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.espresso.Espresso
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.runner.lifecycle.ActivityLifecycleMonitorRegistry
import androidx.test.runner.lifecycle.Stage
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.playback.PodcastPlaybackService
import com.highforthis.core.playback.PodcastPlayerRegistry
import com.highforthis.core.settings.AppLanguage
import com.highforthis.ui.AppNavigationRail
import com.highforthis.ui.SearchTabMinHeight
import com.highforthis.ui.TopTab
import com.highforthis.ui.theme.Appearance
import com.highforthis.ui.theme.HighForThisTheme
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NavigationTests {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    private var scenario: ActivityScenario<MainActivity>? = null

    @Before
    fun setUp() {
        forgetSettings()
        composeRule.enableAccessibilityChecks()
    }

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
        forgetSettings()
    }

    /** Puts the appearance and the language back to the device's, wherever a test left them. */
    private fun forgetSettings() {
        val app = ApplicationProvider.getApplicationContext<HighForThisApplication>()
        UITestFixtures.appKeepsLanguage = false
        app.appearance.choose(Appearance.SYSTEM)
        app.getSharedPreferences("settings", Context.MODE_PRIVATE).edit(commit = true) { clear() }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            app.getSystemService(LocaleManager::class.java).applicationLocales = LocaleList.getEmptyLocaleList()
        }
    }

    /** `dark` is the appearance the launch asks for, over the reader's choice: null leaves it to that. */
    private fun launch(
        fixtureScenario: String = UITestFixtures.SCENARIO_NORMAL,
        dark: Boolean? = false,
        deepLinkUrl: String? = null,
    ) {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val intent =
            Intent(context, MainActivity::class.java).apply {
                if (deepLinkUrl != null) {
                    action = Intent.ACTION_VIEW
                    data = deepLinkUrl.toUri()
                }
                putExtra(EXTRA_UI_TEST_SCENARIO, fixtureScenario)
                if (dark != null) putExtra(EXTRA_UI_TEST_DARK, dark)
            }
        scenario = ActivityScenario.launch(intent)
        composeRule.waitForIdle()
    }

    /** Whether the screen is drawn dark: the average of a grid of its pixels is nearer black than white. */
    private fun screenIsDark(): Boolean {
        val screen =
            composeRule
                .onAllNodes(isRoot())
                .onFirst()
                .captureToImage()
                .asAndroidBitmap()
        val points =
            (1..9).flatMap { x ->
                (1..9).map { y ->
                    androidx.compose.ui.graphics
                        .Color(screen.getPixel(screen.width * x / 10, screen.height * y / 10))
                        .luminance()
                }
            }
        return points.average() < 0.5
    }

    private fun choose(setting: String) {
        waitForTag("settings")
        composeRule.onNodeWithTag("settings").performClick()
        waitForTag(setting)
        composeRule.onNodeWithTag(setting).performClick()
    }

    private fun assertChosen(setting: String) {
        waitForTag("settings")
        composeRule.onNodeWithTag("settings").performClick()
        waitForTag(setting)
        composeRule.onNodeWithTag(setting).assertIsSelected()
        composeRule.onNodeWithTag(setting).performClick()
    }

    /** Spanish from the menu, in words and in dates, and then the device's English again. */
    private fun chooseSpanishAndTheDevicesLanguageAgain() {
        launch()
        waitForText("Recommended Shows")
        waitForText("November 2025")

        choose("language-es")
        waitForText("Conciertos recomendados")
        waitForText("noviembre", substring = true, ignoreCase = true)
        composeRule.onNodeWithTag("tab-podcast").performClick()
        waitForText("Episodios del podcast")
        assertChosen("language-es")

        choose("language-system")
        waitForText("Podcast Episodes")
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

    /** Back from a screen. What a list has opened beside it has no button of its own for that. */
    private fun goBack() {
        if (composeRule.onAllNodesWithTag("back-button").fetchSemanticsNodes().isEmpty()) {
            Espresso.pressBack()
        } else {
            composeRule.onNodeWithTag("back-button").performClick()
        }
        composeRule.waitForIdle()
    }

    /** The list on the screen that was opened last, which can have the tab's own list beside it. */
    private fun topScreensList() = composeRule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo)).onLast()

    /** History is a tab where there's a rail, and elsewhere a button on the Shows tab. */
    private fun openHistory() {
        waitForTag("settings")
        val hasHistoryTab = composeRule.onAllNodesWithTag("tab-history").fetchSemanticsNodes().isNotEmpty()
        composeRule.onNodeWithTag(if (hasHistoryTab) "tab-history" else "show-history").performClick()
        waitForTag("year-filter")
    }

    private fun openStats() {
        val hasStatsTab = composeRule.onAllNodesWithTag("tab-stats").fetchSemanticsNodes().isNotEmpty()
        if (hasStatsTab) {
            composeRule.onNodeWithTag("tab-stats").performClick()
        } else {
            openHistory()
            waitForTag("show-stats")
            composeRule.onNodeWithTag("show-stats").performClick()
        }
        waitForTag("stats-subject")
    }

    private fun nodeAllText(tag: String): String {
        val node = composeRule.onAllNodesWithTag(tag).onLast().fetchSemanticsNode()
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
    fun settingsStayBelowTheStatusBarWithEitherNavigationLayout() {
        launch()
        waitForTag("settings")
        val settings = composeRule.onNodeWithTag("settings").fetchSemanticsNode().boundsInWindow
        checkNotNull(scenario).onActivity { activity ->
            val insets = checkNotNull(ViewCompat.getRootWindowInsets(activity.window.decorView))
            val top = insets.getInsets(WindowInsetsCompat.Type.statusBars()).top
            assertTrue("Settings at ${settings.top} overlaps the status bar ending at $top", settings.top >= top)
        }
    }

    /** The tabs are below the list on a phone. On a tablet only the system's navigation bar is, which is see-through. */
    @Test
    fun listsReachTheTabsOrTheBottomOfTheWindow() {
        launch()
        waitForTag("load-more")
        val list = composeRule.onNode(hasScrollToIndexAction()).getUnclippedBoundsInRoot()
        val tabs = composeRule.onAllNodesWithTag("bottom-nav").fetchSemanticsNodes()
        val end =
            if (tabs.isEmpty()) {
                composeRule
                    .onAllNodes(isRoot())
                    .onFirst()
                    .getUnclippedBoundsInRoot()
                    .bottom
            } else {
                composeRule.onNodeWithTag("bottom-nav").getUnclippedBoundsInRoot().top
            }
        assertEquals(end.value, list.bottom.value, 1f)
    }

    @Test
    fun aShortWindowCanReachBothEndsOfTheNavigationRail() {
        launch()
        checkNotNull(scenario).onActivity { activity ->
            activity.setContent {
                HighForThisTheme {
                    var selected by remember { mutableStateOf(TopTab.SHOWS) }
                    Box {
                        AppNavigationRail(TopTab.entries, selected, { selected = it }, Modifier.height(320.dp))
                    }
                }
            }
        }

        for (tab in listOf("tab-search", "tab-shows")) {
            composeRule
                .onNodeWithTag(tab)
                .performScrollTo()
                .assertIsDisplayed()
                .performClick()
                .assertIsSelected()
        }
    }

    @Test
    fun settingsChooseTheAppearance() {
        launch(dark = null)
        waitForText("Recommended Shows")

        choose("appearance-dark")
        composeRule.waitUntil(5_000L) { screenIsDark() }
        assertChosen("appearance-dark")

        choose("appearance-light")
        composeRule.waitUntil(5_000L) { !screenIsDark() }

        // The choice is kept, and the next launch has it
        choose("appearance-dark")
        composeRule.waitUntil(5_000L) { screenIsDark() }
        scenario?.close()
        launch(dark = null)
        waitForText("Recommended Shows")
        assertTrue(screenIsDark())
    }

    @Test
    fun languageMovesToAndroidOnlyOnceAndRespectsSystemSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val app = ApplicationProvider.getApplicationContext<HighForThisApplication>()
        val settings = app.getSharedPreferences("settings", Context.MODE_PRIVATE)
        val manager = app.getSystemService(LocaleManager::class.java)
        settings.edit(commit = true) { putString("language", "es") }
        AppLanguage.migrate(app)
        assertEquals("es", manager.applicationLocales.toLanguageTags())
        assertFalse(settings.contains("language"))

        settings.edit(commit = true) { putString("language", "fr") }
        AppLanguage.migrate(app)
        assertEquals("es", manager.applicationLocales.toLanguageTags())
        manager.applicationLocales = LocaleList.getEmptyLocaleList()
        AppLanguage.migrate(app)
        assertTrue(manager.applicationLocales.isEmpty)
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
    fun showArtistAndVenueNavigation() {
        launch()
        openHistory()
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

        goBack()
        waitForTag("venue-sample-hall")
        composeRule.onNodeWithTag("venue-sample-hall").performClick()

        waitForTag("venue-map")
        composeRule.onNodeWithText("© OpenMapTiles").assertIsDisplayed().assertHasClickAction()
        composeRule.onNodeWithText("© OpenStreetMap contributors").assertIsDisplayed().assertHasClickAction()
        topScreensList()
            .performScrollToNode(hasTestTag("show-show-2025-0"))
        val venueShowText = nodeAllText("show-show-2025-0")
        assertTrue("Expected Evening Set in $venueShowText", venueShowText.contains("Evening Set"))
        assertFalse("Unexpected Sample Hall in $venueShowText", venueShowText.contains("Sample Hall"))
    }

    @Test
    fun artistsHistorySaysWhoseItIs() {
        launch()
        openHistory()
        waitForTag("show-show-2025-0")
        composeRule.onNodeWithTag("show-show-2025-0").performClick()
        waitForTag("artist-sample-artist")
        composeRule.onNodeWithTag("artist-sample-artist").performClick()

        waitForText("Attended", ignoreCase = true)
        topScreensList()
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
        // TalkBack has no use for the stars between the names.
        composeRule.onNodeWithText("★").assertDoesNotExist()
        composeRule.onNodeWithTag("stats-sample-artist").performScrollTo().performClick()

        waitForText("Recommended Shows", ignoreCase = true)
        goBack()

        waitForTag("stats-subject")
        composeRule.onNodeWithText("Venues").performScrollTo().performClick()
        waitForText("Most Visited", ignoreCase = true)
        composeRule.onNodeWithTag("stats-sample-hall").performScrollTo().performClick()
        waitForTag("venue-map")
        goBack()
        waitForText("Most Visited", ignoreCase = true)
    }

    @Test
    fun historyCanLoadEveryPage() {
        launch()
        openHistory()
        waitForTag("load-more")
        composeRule.onNodeWithTag("load-more").performClick()
        waitForTag("show-show-2025-3")
        topScreensList()
            .performScrollToNode(hasTestTag("load-more"))
        composeRule.onNodeWithTag("load-more").performClick()
        waitForTag("show-show-2025-4")
        composeRule.waitUntil(5_000L) {
            composeRule.onAllNodesWithTag("load-more").fetchSemanticsNodes().isEmpty()
        }
    }

    @Test
    fun loadedPagesOutliveTheActivity() {
        launch()
        openHistory()
        waitForTag("load-more")
        composeRule.onNodeWithTag("load-more").performClick()
        waitForTag("show-show-2025-3")

        // As turning the phone, folding it or changing the language does
        scenario?.recreate()
        waitForTag("show-show-2025-0")
        composeRule.onNodeWithTag("show-show-2025-3").assertExists()
    }

    /**
     * Waits for the activity that takes the place of [before]. Compose's own waiting has no end if it begins on a window
     * that is closing.
     */
    private fun waitForRestart(before: MainActivity) {
        val deadline = SystemClock.uptimeMillis() + 10_000L
        var hasRestarted = false
        while (!hasRestarted) {
            check(SystemClock.uptimeMillis() < deadline) { "The activity didn't start again" }
            SystemClock.sleep(50L)
            InstrumentationRegistry.getInstrumentation().runOnMainSync {
                val resumed = ActivityLifecycleMonitorRegistry.getInstance().getActivitiesInStage(Stage.RESUMED)
                hasRestarted = before.isDestroyed && resumed.any { it is MainActivity }
            }
        }
    }

    /** Turns the device, if it isn't on its side already, and waits for the activity that starts for it. */
    private fun turnToLandscape() {
        var turned: MainActivity? = null
        scenario!!.onActivity {
            if (it.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE) {
                turned = it
                it.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            }
        }
        turned?.let(::waitForRestart)
    }

    /** On its side, a phone is wide enough for the tabs to move to a rail, and for the lists to be in another layout. */
    @Test
    fun loadedPagesOutliveATurnOfThePhone() {
        launch()
        openHistory()
        waitForTag("load-more")
        composeRule.onNodeWithTag("load-more").performClick()
        waitForTag("show-show-2025-3")

        turnToLandscape()
        waitForTag("tab-stats")
        composeRule.onNode(hasScrollToIndexAction()).performScrollToNode(hasTestTag("show-show-2025-3"))
    }

    @Test
    fun systemBackReturnsThroughATabsScreens() {
        launch()
        waitForTag("show-show-2025-1")
        composeRule.onNodeWithTag("show-show-2025-1").performClick()
        waitForTag("artist-sample-artist")
        composeRule.onNodeWithTag("artist-sample-artist").performClick()
        composeRule.onNodeWithTag("artist-sample-artist").assertDoesNotExist()

        Espresso.pressBack()
        waitForTag("artist-sample-artist")
        Espresso.pressBack()
        waitForTag("show-show-2025-1")
        composeRule.onNodeWithTag("artist-sample-artist").assertDoesNotExist()
        composeRule.onNodeWithTag("back-button").assertDoesNotExist()
    }

    /** Presses a key as a keyboard does, with Ctrl held down or not. */
    private fun press(
        keyCode: Int,
        ctrl: Boolean = true,
    ) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val now = SystemClock.uptimeMillis()
        val modifiers = if (ctrl) KeyEvent.META_CTRL_ON or KeyEvent.META_CTRL_LEFT_ON else 0
        for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
            instrumentation.sendKeySync(KeyEvent(now, now, action, keyCode, 0, modifiers))
        }
        composeRule.waitForIdle()
    }

    @Test
    fun keyboardSwitchesTabsAndRefreshes() {
        launch()
        waitForTag("show-show-2025-0")
        press(KeyEvent.KEYCODE_4)
        waitForTag("post-post-1")
        composeRule.onNodeWithTag("tab-posts").assertIsSelected()
        press(KeyEvent.KEYCODE_1)
        composeRule.onNodeWithTag("tab-shows").assertIsSelected()
        // Without Ctrl a number is only a number.
        press(KeyEvent.KEYCODE_4, ctrl = false)
        composeRule.onNodeWithTag("tab-shows").assertIsSelected()

        val freshness = ApplicationProvider.getApplicationContext<HighForThisApplication>().freshnessPolicy
        val loads = freshness.generation.value
        press(KeyEvent.KEYCODE_R)
        composeRule.waitUntil(5_000) { freshness.generation.value == loads + 1 }
        press(KeyEvent.KEYCODE_F5, ctrl = false)
        composeRule.waitUntil(5_000) { freshness.generation.value == loads + 2 }
        waitForTag("show-show-2025-0")

        press(KeyEvent.KEYCODE_F)
        waitForTag("search-box")
        search("sample")
        waitForTag("artist-sample-artist")
        composeRule.onNodeWithTag("artist-sample-artist").performClick()
        waitForText("Artist Website")
        // The search that's open comes back, with its words and the cursor.
        press(KeyEvent.KEYCODE_F)
        waitForTag("artist-sample-artist")
        assertSearched("sample")
        composeRule.onNodeWithTag("search-box").assertIsFocused()
    }

    /** This window has a tab for the search, and no room for the box beside what was opened from it. */
    @Test
    fun ctrlFUncoversTheSearchBox() {
        resizeScreen(700)
        try {
            launch()
            waitForTag("tab-search")
            openSearch()
            search("sample")
            waitForTag("artist-sample-artist")
            composeRule.onNodeWithTag("artist-sample-artist").performClick()
            waitForText("Artist Website")
            press(KeyEvent.KEYCODE_F)
            waitForTag("artist-sample-artist")
            assertSearched("sample")
            composeRule.onNodeWithTag("search-box").assertIsFocused()
        } finally {
            resizeScreen(null)
        }
    }

    @Test
    fun systemListsTheKeyboardShortcuts() {
        launch()
        scenario!!.onActivity { activity ->
            val groups = mutableListOf<KeyboardShortcutGroup>()
            activity.onProvideKeyboardShortcuts(groups, null, 0)
            val keys = groups.flatMap { it.items }.associate { it.keycode to it.label.toString() }
            assertEquals("Shows", keys[KeyEvent.KEYCODE_1])
            assertEquals("Places", keys[KeyEvent.KEYCODE_5])
            val window = activity.resources.configuration
            val hasRail = window.screenWidthDp >= 600
            assertEquals(if (hasRail) "History" else null, keys[KeyEvent.KEYCODE_6])
            assertEquals(if (hasRail) "Stats" else null, keys[KeyEvent.KEYCODE_7])
            val hasSearchTab = hasRail && window.screenHeightDp.dp >= SearchTabMinHeight
            assertEquals(if (hasSearchTab) "Search" else null, keys[KeyEvent.KEYCODE_8])
            assertEquals("Search", keys[KeyEvent.KEYCODE_F])
            assertEquals("Refresh", keys[KeyEvent.KEYCODE_R])
            assertEquals("Refresh", keys[KeyEvent.KEYCODE_F5])
        }
    }

    @Test
    fun longPressNamesAnIconButton() {
        launch()
        waitForTag("settings")
        composeRule.onNodeWithText("Settings").assertDoesNotExist()
        composeRule.onNodeWithTag("settings").performTouchInput { longClick() }
        waitForText("Settings")
    }

    @Test
    fun aListStaysBesideWhatItOpensWhereBothFit() {
        launch()
        waitForTag("show-show-2025-1")
        scenario!!.onActivity {
            val window = it.resources.configuration
            assumeTrue("This window has room for one pane", window.screenWidthDp >= 840 && window.screenHeightDp >= 480)
        }
        composeRule.onNodeWithTag("show-show-2025-1").performClick()
        waitForTag("event-website")
        composeRule.onNode(isSelected() and hasAnyAncestor(hasTestTag("show-show-2025-1"))).assertIsDisplayed()
        composeRule.onNodeWithTag("back-button").assertDoesNotExist()

        // Another show takes the first one's place, along with what was opened from it.
        composeRule.onNodeWithTag("artist-sample-artist").performClick()
        waitForTag("back-button")
        composeRule.onAllNodesWithTag("show-show-2025-0").onFirst().performClick()
        waitForTag("event-website")
        composeRule.onNode(isSelected() and hasAnyAncestor(hasTestTag("show-show-2025-0"))).assertIsDisplayed()
        composeRule.onNodeWithTag("back-button").assertDoesNotExist()

        Espresso.pressBack()
        composeRule.onNodeWithTag("event-website").assertDoesNotExist()
        composeRule.onNodeWithTag("show-show-2025-0").assertIsDisplayed()
    }

    @Test
    fun loadedPagesOutliveAScreenOnTop() {
        launch(deepLinkUrl = "https://highforthis.com/artist/sample-artist")
        waitForText("Attended", ignoreCase = true)
        topScreensList()
            .performScrollToNode(hasTestTag("view-all-history"))
        composeRule.onNodeWithTag("view-all-history").performClick()
        // Only this list has years. On a tablet, the list beside it has a Load More too.
        waitForTag("year-filter")
        composeRule.onAllNodesWithTag("load-more").onLast().performClick()
        waitForTag("show-show-2025-3")
        composeRule.onNodeWithTag("show-show-2025-3").performClick()
        waitForTag("event-website")

        goBack()
        waitForTag("show-show-2025-0")
        composeRule.onNodeWithTag("show-show-2025-3").assertExists()

        // Leaving the list forgets it, and opening it again starts with the first page.
        goBack()
        waitForTag("view-all-history")
        composeRule.onNodeWithTag("view-all-history").performClick()
        waitForTag("year-filter")
        assertTrue(composeRule.onAllNodesWithTag("show-show-2025-3").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun emptyYearKeepsFilterAndCanReturnToMostRecentYear() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_EMPTY_YEAR)
        openHistory()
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

    /** Search is a tab where the rail has room for it, and elsewhere a button on every tab's first screen. */
    private fun openSearch() {
        waitForTag("settings")
        val hasSearchTab = composeRule.onAllNodesWithTag("tab-search").fetchSemanticsNodes().isNotEmpty()
        composeRule.onNodeWithTag(if (hasSearchTab) "tab-search" else "open-search").performClick()
        waitForText("Find an artist, a venue, a restaurant, a city or a year.")
    }

    private fun search(text: String) {
        composeRule.onNodeWithTag("search-box").performTextReplacement(text)
    }

    private fun assertSearched(text: String) {
        val box = composeRule.onNodeWithTag("search-box").fetchSemanticsNode()
        assertEquals(text, box.config[SemanticsProperties.EditableText].text)
    }

    @Test
    fun searchFindsEveryKindAndKeepsItsResults() {
        launch()
        openSearch()
        search("sample")
        waitForTag("artist-sample-artist")
        val found =
            listOf(
                "venue-sample-hall",
                "place-corner-pizza",
                "show-show-2025-3",
                "video-video-0",
                "post-post-1",
                "podcast-podcast-0",
            )
        for (tag in found) {
            topScreensList().performScrollToNode(hasTestTag(tag))
        }

        // There are six shows, and room here for four.
        topScreensList().performScrollToNode(hasTestTag("search-all-shows"))
        composeRule.onNodeWithTag("search-all-shows").performClick()
        repeat(2) {
            waitForTag("load-more")
            topScreensList().performScrollToNode(hasTestTag("load-more"))
            composeRule.onNodeWithTag("load-more").performClick()
            composeRule.waitForIdle()
        }
        waitForTag("show-show-2025-5")

        goBack()
        waitForTag("search-all-shows")
        assertSearched("sample")
        topScreensList().performScrollToNode(hasTestTag("artist-sample-artist"))
        composeRule.onNodeWithTag("artist-sample-artist").performClick()
        waitForText("Artist Website")
        goBack()
        waitForTag("artist-sample-artist")
        assertSearched("sample")
    }

    @Test
    fun searchOpensAPlaceOverItsResults() {
        launch()
        openSearch()
        search("sample")
        waitForTag("artist-sample-artist")
        topScreensList().performScrollToNode(hasTestTag("place-corner-pizza"))
        composeRule.onNodeWithTag("place-corner-pizza").performClick()
        waitForTag("place-sheet")
        waitForText("Get the square slice.")
        composeRule.onNodeWithTag("place-open-in-maps").assertExists()
        Espresso.pressBack()
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag("place-sheet").fetchSemanticsNodes().isEmpty() }
        waitForTag("place-corner-pizza")
        assertSearched("sample")
    }

    @Test
    fun searchSaysWhenNothingMatches() {
        launch()
        openSearch()
        search("sampel")
        waitForText("Nothing matches “sampel”. These are the closest names.")
        waitForTag("artist-sample-artist")
        composeRule.onNodeWithTag("show-show-2025-0").assertDoesNotExist()

        search("nothing")
        waitForText("Nothing found for “nothing”. Try an artist, a venue, a restaurant, a city or a year.")
        composeRule.onNodeWithTag("artist-sample-artist").assertDoesNotExist()

        composeRule.onNodeWithTag("clear-search").performClick()
        waitForText("Find an artist, a venue, a restaurant, a city or a year.")
        assertSearched("")
    }

    @Test
    fun aSearchThatFailsCanRetry() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_FAIL_SEARCH_ONCE)
        openSearch()
        search("sample")
        waitForTag("retry-load")
        composeRule.onNodeWithTag("retry-load").performClick()
        waitForTag("artist-sample-artist")
        composeRule.onNodeWithTag("retry-load").assertDoesNotExist()
    }

    private fun runShell(command: String): String {
        val output = InstrumentationRegistry.getInstrumentation().uiAutomation.executeShellCommand(command)
        // The command has finished at the end of its output.
        return ParcelFileDescriptor.AutoCloseInputStream(output).bufferedReader().use { it.readText() }
    }

    /** Makes the shorter side of the screen [dp] wide, as a phone that folds has two widths. Null is the device's own. */
    private fun resizeScreen(dp: Int?) {
        val screen =
            InstrumentationRegistry
                .getInstrumentation()
                .targetContext.resources.displayMetrics
        val density = dp?.let { "${minOf(screen.widthPixels, screen.heightPixels) * DisplayMetrics.DENSITY_DEFAULT / it}" }
        assertEquals("", runShell("wm density ${density ?: "reset"}"))
    }

    /** Folds or unfolds the phone while the app is open, and waits for the activity that starts for it. */
    private fun foldScreen(dp: Int) {
        var before: MainActivity? = null
        checkNotNull(scenario).onActivity { before = it }
        resizeScreen(dp)
        waitForRestart(checkNotNull(before))
    }

    /** A folded phone has no room for a Search tab, so the search goes on over the shows until it's unfolded again. */
    @Test
    fun aSearchOutlivesItsTab() {
        resizeScreen(700)
        try {
            launch()
            waitForTag("tab-search")
            openSearch()
            search("sample")
            waitForTag("artist-sample-artist")
            composeRule.onNodeWithTag("artist-sample-artist").performClick()
            waitForText("Artist Website")

            foldScreen(400)
            waitForText("Artist Website")
            composeRule.onNodeWithTag("tab-search").assertDoesNotExist()
            composeRule.onNodeWithTag("tab-shows").assertIsSelected()
            goBack()
            waitForTag("artist-sample-artist")
            assertSearched("sample")

            // Opening a search on another tab keeps this tab's search untouched.
            composeRule.onNodeWithTag("tab-posts").performClick()
            openSearch()
            assertSearched("")
            composeRule.onNodeWithTag("tab-shows").performClick()
            waitForTag("artist-sample-artist")
            assertSearched("sample")

            // Loaded View All pages survive unfolding to the Search tab.
            topScreensList().performScrollToNode(hasTestTag("search-all-shows"))
            composeRule.onNodeWithTag("search-all-shows").performClick()
            repeat(2) {
                // A folded tablet is so low that the button isn't there until the list is scrolled to it.
                composeRule.waitUntil(10_000) {
                    runCatching { topScreensList().performScrollToNode(hasTestTag("load-more")) }.isSuccess
                }
                composeRule.onNodeWithTag("load-more").performClick()
                composeRule.waitForIdle()
            }
            waitForTag("show-show-2025-5")

            foldScreen(700)
            waitForTag("show-show-2025-5")
            composeRule.onNodeWithTag("tab-search").assertIsSelected()
            goBack()
            // The search keeps its place too, which can be past the artist.
            waitForTag("search-all-shows")
            topScreensList().performScrollToNode(hasTestTag("artist-sample-artist"))
            assertSearched("sample")
            composeRule.onNodeWithTag("tab-shows").performClick()
            waitForText("Recommended Shows")
            composeRule.onNodeWithTag("search-box").assertDoesNotExist()
        } finally {
            resizeScreen(null)
        }
    }

    /** An unfolded phone has a tab for the stats. The room beside History is for a show. */
    @Test
    fun theStatsMoveBetweenHistoryAndTheirTab() {
        // Narrow enough for the tabs to be at the bottom of a tablet on its side too
        resizeScreen(350)
        try {
            launch()
            openStats()
            composeRule.onNodeWithTag("stats-sample-artist").performScrollTo().performClick()
            waitForText("Artist Website")

            foldScreen(900)
            waitForText("Artist Website")
            composeRule.onNodeWithTag("tab-stats").assertIsSelected()
            goBack()
            waitForTag("stats-subject")
            composeRule.onNodeWithTag("settings").assertExists()

            foldScreen(350)
            waitForTag("stats-subject")
            composeRule.onNodeWithTag("tab-shows").assertIsSelected()
            goBack()
            waitForTag("show-stats")
            goBack()
            waitForTag("show-history")
        } finally {
            resizeScreen(null)
        }
    }

    /** On a phone the history is over the shows, with whatever it opened, and an unfolded phone has a tab for it. */
    @Test
    fun theHistoryMovesBetweenShowsAndItsTab() {
        resizeScreen(350)
        try {
            launch()
            openHistory()
            topScreensList().performScrollToNode(hasTestTag("load-more"))
            composeRule.onNodeWithTag("load-more").performClick()
            composeRule.waitUntil(10_000) {
                runCatching { topScreensList().performScrollToNode(hasTestTag("show-show-2025-3")) }.isSuccess
            }

            foldScreen(900)
            waitForTag("year-filter")
            composeRule.onNodeWithTag("tab-history").assertIsSelected()
            // The pages it had loaded came along, and there's nothing to go back to.
            topScreensList().performScrollToNode(hasTestTag("show-show-2025-3"))
            composeRule.onNodeWithTag("back-button").assertDoesNotExist()
            composeRule.onNodeWithTag("tab-shows").performClick()
            waitForText("Recommended Shows")
            composeRule.onNodeWithTag("show-history").assertDoesNotExist()
            composeRule.onNodeWithTag("tab-history").performClick()

            foldScreen(350)
            waitForTag("year-filter")
            composeRule.onNodeWithTag("tab-shows").assertIsSelected()
            goBack()
            waitForTag("show-history")
        } finally {
            resizeScreen(null)
        }
    }

    /** Links to the history and the stats open them over the shows on a phone, and in their tabs elsewhere. */
    @Test
    fun aLinkToTheStatsHasTheHistoryUnderThemOnAPhone() {
        launch(deepLinkUrl = "https://highforthis.com/shows/stats")
        waitForTag("stats-subject")
        if (composeRule.onAllNodesWithTag("tab-stats").fetchSemanticsNodes().isNotEmpty()) {
            composeRule.onNodeWithTag("tab-stats").assertIsSelected()
            return
        }
        composeRule.onNodeWithTag("tab-shows").assertIsSelected()
        goBack()
        waitForTag("year-filter")
        goBack()
        waitForTag("show-history")
    }

    /** All the tabs are in the rail without scrolling at the least height that has a Search tab. */
    @Test
    fun theRailHasRoomForEveryTab() {
        launch()
        checkNotNull(scenario).onActivity { activity ->
            activity.setContent {
                HighForThisTheme {
                    Box { AppNavigationRail(TopTab.entries, TopTab.SHOWS, {}, Modifier.height(SearchTabMinHeight)) }
                }
            }
        }
        val scroll = composeRule.onNode(hasScrollAction()).fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange]
        assertEquals(0f, scroll.maxValue(), 0f)
    }

    private fun scrollToPlace(tag: String) {
        waitForTag("place-kind")
        topScreensList().performScrollToNode(hasTestTag(tag))
    }

    private fun assertNoNode(tag: String) = composeRule.onNodeWithTag(tag).assertDoesNotExist()

    @Test
    fun placesAreBrowsedByCuisineAndNeighborhood() {
        launch()
        composeRule.onNodeWithTag("tab-places").performClick()
        waitForTag("places-map")
        scrollToPlace("view-all-places")
        composeRule.onNodeWithText("View All 6 Places").assertIsDisplayed()

        // The bars have no cuisines.
        topScreensList().performScrollToNode(hasTestTag("place-kind"))
        composeRule.onNodeWithTag("place-kind-drinks").performClick()
        scrollToPlace("neighborhood-williamsburg")
        assertNoNode("cuisine-pizza")
        composeRule.onNodeWithText("View All 2 Places").assertExists()
        topScreensList().performScrollToNode(hasTestTag("place-kind"))
        composeRule.onNodeWithTag("place-kind-all").performClick()

        scrollToPlace("cuisine-pizza")
        composeRule.onNodeWithTag("cuisine-pizza").performClick()
        waitForTag("clear-filters")
        waitForText("2 places")
        // A menu has only what the other one leaves.
        composeRule.onNodeWithTag("filter-neighborhood").performClick()
        waitForTag("choose-bushwick")
        composeRule.onNodeWithTag("choose-bushwick").performClick()
        waitForText("1 place")
        composeRule.onNodeWithTag("filter-cuisine").performClick()
        waitForTag("choose-pizza")
        assertNoNode("choose-thai")
        composeRule.onNodeWithTag("choose-pizza").performClick()

        composeRule.onNodeWithTag("clear-filters").performClick()
        topScreensList().performScrollToNode(hasTestTag("place-second-slice"))
        // Those without a neighborhood are last.
        topScreensList().performScrollToNode(hasContentDescription("Elsewhere"))
        topScreensList().performScrollToNode(hasTestTag("place-old-bar"))
        goBack()
        waitForTag("place-kind")
    }

    @Test
    fun aPlaceOpensFromItsRowWithWhatThereIsToSay() {
        launch(deepLinkUrl = "https://highforthis.com/es/places?view=all")
        waitForTag("places-map")
        topScreensList().performScrollToNode(hasTestTag("place-corner-pizza"))
        composeRule.onNodeWithTag("place-corner-pizza").performClick()
        waitForText("Get the square slice.")
        composeRule.onNodeWithTag("place-open-in-maps").assertExists()
        composeRule.onNodeWithTag("place-website").assertExists()
        Espresso.pressBack()
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag("place-sheet").fetchSemanticsNodes().isEmpty() }

        // This one has nothing but its name.
        topScreensList().performScrollToNode(hasTestTag("place-old-bar"))
        composeRule.onNodeWithTag("place-old-bar").performClick()
        waitForTag("place-sheet")
        assertNoNode("place-open-in-maps")
        assertNoNode("place-website")
    }

    /** The only pin is a little above the middle of the map, to leave room for the credits. */
    @Test
    fun aPinOpensItsPlace() {
        launch(deepLinkUrl = "https://highforthis.com/places?neighborhood=bushwick&cuisine=pizza")
        tapTheOnlyPin(opens = "place-sheet")
        composeRule.onAllNodesWithText("Second Slice", ignoreCase = true).onLast().assertExists()
    }

    /** However close the map came, these would still be one pin. */
    @Test
    fun aPinOfPlacesAtOneSpotOpensThemAll() {
        launch(deepLinkUrl = "https://highforthis.com/places?neighborhood=williamsburg")
        tapTheOnlyPin(opens = "places-together")
        composeRule.onNode(hasTestTag("place-noodle-room") and hasAnyAncestor(hasTestTag("places-together"))).performClick()
        waitForTag("place-sheet")
        assertNoNode("places-together")
        composeRule.onAllNodesWithText("Noodle Room", ignoreCase = true).onLast().assertExists()
    }

    private fun tapTheOnlyPin(opens: String) {
        waitForTag("places-map")
        composeRule.waitUntil(20_000) {
            composeRule.onNodeWithTag("places-map").performTouchInput { click(center.copy(y = center.y - 16.dp.toPx())) }
            SystemClock.sleep(500)
            composeRule.onAllNodesWithTag(opens).fetchSemanticsNodes().isNotEmpty()
        }
    }

    @Test
    fun linksToPlacesKeepTheKindAndForgetUnknownFilters() {
        launch(deepLinkUrl = "https://highforthis.com/fr/places/drinks")
        waitForTag("place-kind-drinks")
        composeRule.onNodeWithTag("place-kind-drinks").assertIsSelected()
        scenario?.recreate()
        waitForTag("place-kind-drinks")
        composeRule.onNodeWithTag("place-kind-drinks").assertIsSelected()

        openLink("https://highforthis.com/places/eats?cuisine=nope&neighborhood=williamsburg")
        waitForText("Eats")
        waitForText("2 places")
        topScreensList().performScrollToNode(hasTestTag("place-noodle-room"))
        assertNoNode("place-night-bar")
    }

    private fun openLink(url: String) {
        checkNotNull(scenario).onActivity { activity ->
            InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(
                activity,
                Intent(Intent.ACTION_VIEW, url.toUri(), activity, MainActivity::class.java),
            )
        }
    }

    /** The site has a search's results link to them this way. */
    @Test
    fun aLinkToOnePlaceOpensItOnce() {
        launch(deepLinkUrl = "https://highforthis.com/places?place=corner-pizza")
        waitForTag("place-sheet")
        waitForText("Get the square slice.")
        Espresso.pressBack()
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag("place-sheet").fetchSemanticsNodes().isEmpty() }
        scenario?.recreate()
        waitForTag("places-map")
        assertNoNode("place-sheet")

        openLink("https://highforthis.com/fr/places?place=noodle-room")
        waitForTag("place-sheet")
        composeRule.onAllNodesWithText("Noodle Room", ignoreCase = true).onLast().assertExists()

        // One that has gone since leaves the places to browse.
        openLink("https://highforthis.com/places?place=gone")
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag("place-sheet").fetchSemanticsNodes().isEmpty() }
        waitForTag("places-map")
    }

    @Test
    fun aPlacesLinkKeepsTheLoadStartedByThePreviousScreen() {
        val started = CountDownLatch(1)
        val respond = CountDownLatch(1)
        UITestFixtures.beforePlacesPage = {
            started.countDown()
            respond.await(15, TimeUnit.SECONDS)
        }
        try {
            launch(deepLinkUrl = "https://highforthis.com/places")
            assertTrue(started.await(5, TimeUnit.SECONDS))
            openLink("https://highforthis.com/places/eats?cuisine=pizza")
            waitForText("Eats")
            composeRule.waitForIdle()
        } finally {
            UITestFixtures.beforePlacesPage = null
            respond.countDown()
        }
        waitForText("2 places")
    }

    @Test
    fun aPlacesLinkClosesThePreviousPin() {
        launch(deepLinkUrl = "https://highforthis.com/places/drinks")
        tapTheOnlyPin(opens = "place-sheet")
        openLink("https://highforthis.com/places/eats")
        composeRule.waitUntil(5_000) { composeRule.onAllNodesWithTag("place-sheet").fetchSemanticsNodes().isEmpty() }
        composeRule.onNodeWithTag("place-kind-eats").assertIsSelected()
    }

    @Test
    fun placesThatFailToLoadCanRetryAndNoneSaysSo() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_FAIL_NEXT_PAGE_ONCE)
        composeRule.onNodeWithTag("tab-places").performClick()
        waitForTag("retry-load")
        composeRule.onNodeWithTag("retry-load").performClick()
        waitForTag("places-map")
        assertNoNode("retry-load")
        scenario?.close()

        launch(fixtureScenario = UITestFixtures.SCENARIO_EMPTY)
        composeRule.onNodeWithTag("tab-places").performClick()
        waitForText("No places yet. Please check back soon.")
        assertNoNode("places-map")
    }

    /** The keyboard covers the mini player and the tabs, and what's found has all the room above it. */
    @Test
    fun searchResultsEndAtTheKeyboard() {
        // An emulator has a keyboard of its own, which keeps the one on the screen away.
        runShell("settings put secure show_ime_with_hard_keyboard 1")
        try {
            for (width in listOf(400, 700)) {
                resizeScreen(width)
                launch()
                composeRule.onNodeWithTag("tab-podcast").performClick()
                waitForTag("podcast-podcast-0")
                composeRule.onNodeWithTag("podcast-podcast-0").performClick()
                waitForTag("episode-play-pause")
                composeRule.onNodeWithTag("episode-play-pause").performClick()
                waitForTag("open-player")
                composeRule.onNodeWithTag("tab-shows").performClick()
                openSearch()
                search("sample")
                // The heading is all there's room for in the smallest window of a tablet on its side.
                waitForText("Artists", ignoreCase = true)

                var keyboard = 0
                var keyboardTop = 0f
                composeRule.waitUntil(10_000L) {
                    checkNotNull(scenario).onActivity { activity ->
                        val window = activity.window.decorView
                        val insets = checkNotNull(ViewCompat.getRootWindowInsets(window))
                        keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
                        keyboardTop = (window.height - keyboard).toFloat()
                    }
                    keyboard > 0
                }
                composeRule.waitForIdle()
                assertEquals(keyboardTop, topScreensList().fetchSemanticsNode().boundsInWindow.bottom, 1f)
                scenario?.close()
            }
        } finally {
            resizeScreen(null)
            runShell("settings delete secure show_ime_with_hard_keyboard")
        }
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
    @OptIn(UnstableApi::class)
    fun systemPlayerSkipsAndOpensTheApp() {
        launch()
        composeRule.onNodeWithTag("tab-podcast").performClick()
        waitForTag("podcast-podcast-0")
        composeRule.onNodeWithTag("podcast-podcast-0").performClick()
        waitForTag("episode-play-pause")
        composeRule.onNodeWithTag("episode-play-pause").performClick()
        waitForTag("player-play-pause")

        // The lock screen, the notification and a car connect to the session as this controller does.
        val context = ApplicationProvider.getApplicationContext<Context>()
        val token = SessionToken(context, ComponentName(context, PodcastPlaybackService::class.java))
        val connecting = MediaController.Builder(context, token).setApplicationLooper(Looper.getMainLooper()).buildAsync()
        val controller = connecting.get(10, TimeUnit.SECONDS)
        InstrumentationRegistry.getInstrumentation().runOnMainSync {
            assertEquals(context.packageName, controller.sessionActivity?.creatorPackage)
            assertEquals(
                listOf(Player.COMMAND_SEEK_BACK, Player.COMMAND_SEEK_FORWARD),
                controller.mediaButtonPreferences.map { it.playerCommand },
            )
            controller.release()
        }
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
        topScreensList()
            .performScrollToNode(hasText("Listen on Apple Music"))
        composeRule.onNodeWithText("Listen on Apple Music").assertIsDisplayed()

        goBack()
        waitForTag("post-post-0")
        composeRule.onNodeWithTag("post-post-0").performClick()

        waitForText("A second listen")
        val listNode = topScreensList()
        listNode.performScrollToNode(hasText("Music brings people together."))
        listNode.performScrollToNode(hasText("side A\nside B"))
        listNode.performScrollToNode(hasText("2. The encore", substring = true))
        listNode.performScrollToNode(hasText("Original pressing", substring = true))
        listNode.performScrollToNode(hasText("Tape", substring = true))
    }

    @Test
    fun appLinksOpenDetailScreensAndTabs() {
        launch(deepLinkUrl = "https://highforthis.com/es/artist/sample-artist")
        waitForText("Sample Artist", ignoreCase = true)
        waitForText("Recommended Shows", ignoreCase = true)
        goBack()
        waitForTag("show-show-2025-0")

        // Recreate the activity (as on rotation or language change) and verify the next App Link still routes.
        scenario?.recreate()
        composeRule.waitForIdle()
        waitForTag("show-show-2025-0")

        val instrumentation = InstrumentationRegistry.getInstrumentation()
        scenario?.onActivity { activity ->
            instrumentation.callActivityOnNewIntent(
                activity,
                Intent(Intent.ACTION_VIEW, "https://highforthis.com/post/post-0".toUri(), activity, MainActivity::class.java),
            )
        }
        waitForText("A second listen")
        goBack()
        waitForTag("post-post-0")

        scenario?.onActivity { activity ->
            instrumentation.callActivityOnNewIntent(
                activity,
                Intent(
                    Intent.ACTION_VIEW,
                    "https://highforthis.com/fr/shows/stats/artist".toUri(),
                    activity,
                    MainActivity::class.java,
                ),
            )
        }
        waitForText("Most Seen", ignoreCase = true)
    }

    @Test
    fun appLinksKeepTheYearAndTheStatsTheyName() {
        fun open(url: String) {
            scenario?.onActivity { activity ->
                InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(
                    activity,
                    Intent(Intent.ACTION_VIEW, url.toUri(), activity, MainActivity::class.java),
                )
            }
        }

        // The menu has the other years too, though the link opened the list on one.
        launch(deepLinkUrl = "https://highforthis.com/shows/history/2019")
        waitForTag("show-show-2019-0")
        composeRule.onNodeWithTag("year-filter").performClick()
        composeRule.onNodeWithText("2025").performClick()
        waitForTag("show-show-2025-0")

        // With the list on screen, the same link again goes back to its year, which outlives the activity.
        open("https://highforthis.com/es/shows/history/2019")
        waitForTag("show-show-2019-0")
        scenario?.recreate()
        waitForTag("show-show-2019-0")
        open("https://highforthis.com/shows/history")
        waitForTag("show-show-2025-0")

        open("https://highforthis.com/videos/2019")
        waitForTag("video-video-0")
        composeRule.onNodeWithTag("year-filter").assertTextEquals("2019")

        open("https://highforthis.com/shows/stats/venue")
        waitForText("Most Visited", ignoreCase = true)
        composeRule.onNodeWithText("Artists").performScrollTo().performClick()
        waitForText("Most Seen", ignoreCase = true)
        open("https://highforthis.com/fr/shows/stats/venue")
        waitForText("Most Visited", ignoreCase = true)
    }
}
