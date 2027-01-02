package com.highforthis.tv

import android.app.LocaleManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.LocaleList
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeTimeoutException
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertContentDescriptionEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isFocused
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.requestFocus
import androidx.core.content.edit
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.descendants
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.playback.PodcastPlayerRegistry
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView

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
        waitForText("Conciertos")
        waitForTag("language-es")
        composeRule.onNodeWithTag("language-es").assertIsSelected()
        selectTab("shows")
        waitForText("noviembre", substring = true, ignoreCase = true)

        selectTab("settings")
        focusAndSelect("language-system")
        waitForText("Shows")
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

    private fun nodeAllText(tag: String): String = allText(composeRule.onAllNodesWithTag(tag).onFirst().fetchSemanticsNode())

    private fun allText(node: SemanticsNode): String {
        val texts = mutableListOf<String>()

        fun collect(n: SemanticsNode) {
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

    /** What has focus: one thing in each window, such as a dialog's and the screen's behind it. */
    private fun focusedNodes(): List<SemanticsNode> = composeRule.onAllNodes(isFocused()).fetchSemanticsNodes()

    private fun focusedTags(): List<String> = focusedNodes().mapNotNull { it.config.getOrNull(SemanticsProperties.TestTag) }

    /** Waits for focus to reach [tag] by itself, with no key pressed. */
    private fun waitForFocus(tag: String) {
        try {
            composeRule.waitUntil(10_000L) { tag in focusedTags() }
        } catch (timeout: ComposeTimeoutException) {
            throw AssertionError("Expected focus on $tag, but it's on ${focusedTags()}", timeout)
        }
    }

    /** Waits for focus to reach something that says [text] by itself, with no key pressed. */
    private fun waitForFocusOnText(text: String) {
        try {
            composeRule.waitUntil(10_000L) { focusedNodes().any { allText(it).contains(text) } }
        } catch (timeout: ComposeTimeoutException) {
            throw AssertionError("Expected focus on \"$text\", but it's on ${focusedNodes().map(::allText)}", timeout)
        }
    }

    /** Presses a key of the D-pad until focus is on one of [tags], and returns which. */
    private fun moveTo(
        vararg tags: String,
        press: UiDevice.() -> Unit = { pressDPadDown() },
    ): String {
        repeat(60) {
            focusedTags().firstOrNull { it in tags }?.let { return it }
            device.press()
            composeRule.waitForIdle()
        }
        throw AssertionError("The D-pad didn't reach ${tags.joinToString()}: focus is on ${focusedTags()}")
    }

    private fun open(tag: String) {
        moveTo(tag)
        device.pressDPadCenter()
        composeRule.waitForIdle()
    }

    private fun goBack() {
        device.pressBack()
        composeRule.waitForIdle()
    }

    @Test
    fun showsArtistsAndVenuesOpenWithFocusAndBackReturnsItToTheirRow() {
        launch()
        waitForTag("show-show-2025-1")
        open("show-show-2025-1")
        waitForFocusOnText("November 5, 2025")

        open("artist-sample-artist")
        waitForText("Recommended Shows", ignoreCase = true)
        waitForFocusOnText("Sample Artist")

        // The same shows are in both of the artist's sections: focus returns to the section it left.
        moveTo("view-all-history")
        moveTo("show-show-2025-1") { pressDPadUp() }
        device.pressDPadCenter()
        waitForFocusOnText("November 5, 2025")
        goBack()
        waitForFocus("show-show-2025-1")
        device.pressDPadDown()
        waitForFocus("view-all-history")

        device.pressDPadCenter()
        waitForFocusOnText("Show History")
        goBack()
        waitForFocus("view-all-history")
        goBack()
        waitForFocus("artist-sample-artist")

        open("venue-sample-hall")
        waitForFocusOnText("123 Music Street")
        goBack()
        waitForFocus("venue-sample-hall")
        goBack()
        waitForFocus("show-show-2025-1")
    }

    @Test
    fun aListKeepsItsPagesWhileAShowFromItIsOpen() {
        launch()
        waitForTag("show-show-2025-0")
        open("show-show-2025-0")
        waitForFocusOnText("November 5, 2025")
        open("artist-sample-artist")
        waitForText("Recommended Shows", ignoreCase = true)
        open("view-all-history")
        waitForFocusOnText("Show History")
        open("load-more")
        waitForFocus("show-show-2025-2")
        open("load-more")
        waitForFocus("show-show-2025-4")
        device.pressDPadCenter()
        waitForFocusOnText("November 5, 2025")

        goBack()
        waitForFocus("show-show-2025-4")
        device.pressDPadUp()
        waitForFocus("show-show-2025-3")

        // Going back from the list forgets it, and opening it again starts with the first page.
        goBack()
        waitForFocus("view-all-history")
        device.pressDPadCenter()
        waitForFocusOnText("Show History")
        moveTo("load-more")
        assertTrue(composeRule.onAllNodesWithTag("show-show-2025-2").fetchSemanticsNodes().isEmpty())
    }

    @Test
    fun backReturnsFocusToARowOfTheChosenYear() {
        launch()
        waitForTag("show-show-2025-0")
        open("show-show-2025-0")
        waitForFocusOnText("November 5, 2025")
        open("artist-sample-artist")
        waitForText("Recommended Shows", ignoreCase = true)
        open("view-all-history")
        waitForFocusOnText("Show History")
        open("year-filter")
        focusAndSelect("year-option-2019")
        waitForTag("show-show-2019-1")
        open("show-show-2019-1")
        waitForTag("artist-sample-artist")

        goBack()
        waitForFocus("show-show-2019-1")
    }

    @Test
    fun loadedPagesOutliveTheActivity() {
        launch()
        moveTo("tv-tab-history") { pressDPadRight() }
        waitForTag("show-show-2025-0")
        open("load-more")
        waitForFocus("show-show-2025-2")

        // As choosing a language does
        scenario?.recreate()
        waitForTag("tv-tab-history")
        waitForTag("show-show-2025-2")
    }

    @Test
    fun episodesAndPostsOpenWithFocusAndBackReturnsItToTheirRow() {
        launch()
        moveTo("tv-tab-podcast") { pressDPadRight() }
        waitForTag("podcast-podcast-0")
        open("podcast-podcast-0")
        waitForFocus("episode-play-pause")
        goBack()
        waitForFocus("podcast-podcast-0")
        open("podcast-podcast-1")
        waitForText("Audio is unavailable for this episode.")
        waitForFocusOnText("Listening Notes 2")
        goBack()
        waitForFocus("podcast-podcast-1")

        moveTo("tv-tab-podcast") { pressDPadUp() }
        moveTo("tv-tab-posts") { pressDPadRight() }
        waitForTag("post-post-1")
        open("post-post-1")
        waitForTag("post-block-0")
        waitForFocusOnText("Records Worth Hearing 2")
        goBack()
        waitForFocus("post-post-1")
    }

    private fun focusCornerPizza() {
        moveTo("tv-tab-places") { pressDPadRight() }
        waitForTag("places-map")
        open("cuisine-pizza")
        waitForFocusOnText("2 places")
        moveTo("place-corner-pizza")
    }

    private fun whilePlacesLoad(
        start: () -> Unit,
        navigate: () -> Unit,
    ) {
        val started = CountDownLatch(1)
        val respond = CountDownLatch(1)
        UITestFixtures.beforePlacesPage = {
            started.countDown()
            respond.await(15, TimeUnit.SECONDS)
        }
        try {
            start()
            composeRule.waitUntil(5_000L) { started.count == 0L }
            navigate()
        } finally {
            UITestFixtures.beforePlacesPage = null
            respond.countDown()
        }
    }

    @Test
    fun aPlacesRefreshSurvivesOpeningADetail() {
        launch(UITestFixtures.SCENARIO_PLACE_MOVES)
        focusCornerPizza()
        whilePlacesLoad(start = { refresh() }) {
            device.pressDPadCenter()
            waitForFocus("place-detail")
        }
        waitForText("99 New Street", substring = true)
    }

    @Test
    fun aPlacesRetrySurvivesGoingBack() {
        launch(UITestFixtures.SCENARIO_FAIL_REFRESH_ONCE)
        focusCornerPizza()
        device.pressDPadCenter()
        waitForFocus("place-detail")
        refresh()
        waitForTag("retry-load")
        device.pressDPadUp()
        waitForFocus("retry-load")
        whilePlacesLoad(start = { device.pressDPadCenter() }) {
            goBack()
            waitForFocus("place-corner-pizza")
            waitForTag("retry-load")
        }
        composeRule.waitUntil(10_000L) { composeRule.onAllNodesWithTag("retry-load").fetchSemanticsNodes().isEmpty() }
    }

    /** The map has no controls. Check what is in its frame, without relying on downloaded tiles. */
    private fun waitForMapToShow(vararg points: LatLng) {
        waitForTag("places-map")
        var map: MapLibreMap? = null
        scenario!!.onActivity { activity ->
            val root = activity.window.decorView as ViewGroup
            root.descendants
                .filterIsInstance<MapView>()
                .single()
                .getMapAsync { map = it }
        }
        composeRule.waitUntil(10_000L) {
            composeRule.runOnUiThread {
                val bounds = map?.projection?.visibleRegion?.latLngBounds
                bounds != null && points.all { bounds.contains(it) }
            }
        }
    }

    @Test
    fun fixedMapsShowDistantPlacesAndFollowAMovedPlace() {
        launch(UITestFixtures.SCENARIO_PLACE_MOVES)
        moveTo("tv-tab-places") { pressDPadRight() }
        val brooklyn = LatLng(40.715, -73.958)
        val losAngeles = LatLng(34.052, -118.244)
        waitForMapToShow(brooklyn, losAngeles)
        open("view-all-places")
        waitForFocusOnText("6 places")
        waitForMapToShow(brooklyn, losAngeles)
        open("place-corner-pizza")
        waitForFocus("place-detail")
        waitForMapToShow(brooklyn)
        refresh()
        waitForText("99 New Street", substring = true)
        waitForMapToShow(LatLng(40.775, -73.958))
    }

    @Test
    fun aLongPlaceDescriptionScrollsToItsAddressAndBack() {
        launch(UITestFixtures.SCENARIO_LONG_PLACE)
        focusCornerPizza()
        device.pressDPadCenter()
        waitForFocus("place-detail")
        val address = composeRule.onNodeWithText("123 Dinner Street\nBrooklyn, NY 11211", useUnmergedTree = true)
        val detail = composeRule.onNodeWithTag("place-detail")
        val top = detail.fetchSemanticsNode().positionInRoot.y
        assertEquals(0f, address.fetchSemanticsNode().boundsInRoot.height, 1f)
        repeat(10) {
            device.pressDPadDown()
            composeRule.waitForIdle()
        }
        val end = address.fetchSemanticsNode()
        assertEquals(end.size.height.toFloat(), end.boundsInRoot.height, 1f)
        repeat(10) {
            device.pressDPadUp()
            composeRule.waitForIdle()
        }
        assertEquals(top, detail.fetchSemanticsNode().positionInRoot.y, 1f)
        waitForFocus("place-detail")
    }

    @Test
    fun placesAreBrowsedNarrowedAndOpened() {
        launch()
        moveTo("tv-tab-places") { pressDPadRight() }
        waitForTag("places-map")
        // The bars have no cuisines.
        open("place-kind-all")
        moveTo("place-kind-drinks") { pressDPadRight() }
        device.pressDPadCenter()
        composeRule.waitUntil(10_000L) { composeRule.onAllNodesWithTag("cuisine-pizza").fetchSemanticsNodes().isEmpty() }
        moveTo("place-kind-all") { pressDPadLeft() }
        device.pressDPadCenter()

        open("cuisine-pizza")
        waitForFocusOnText("2 places")
        open("filter-neighborhood")
        waitForFocus("choose-")
        open("choose-bushwick")
        waitForFocus("filter-neighborhood")
        waitForText("1 PLACE")
        assertTrue(composeRule.onAllNodesWithTag("place-corner-pizza").fetchSemanticsNodes().isEmpty())
        open("clear-filters")
        waitForFocus("filter-cuisine")

        open("place-corner-pizza")
        waitForFocus("place-detail")
        assertTrue(nodeAllText("place-detail").contains("Get the square slice."))
        assertTrue(composeRule.onAllNodesWithText("Website").fetchSemanticsNodes().isEmpty())
        goBack()
        waitForFocus("place-corner-pizza")
        // The last one has nothing but its name.
        open("place-old-bar")
        waitForFocus("place-detail")
        goBack()
        waitForFocus("place-old-bar")
        goBack()
        waitForFocus("cuisine-pizza")
        goBack()
        waitForFocus("tv-tab-places")
    }

    @Test
    fun backFromAnArtistReturnsFocusToTheirPlaceInTheStats() {
        launch()
        moveTo("tv-tab-stats") { pressDPadRight() }
        waitForTag("stats-sample-artist")
        open("stats-artist-3")
        waitForText("Recommended Shows", ignoreCase = true)
        goBack()
        waitForFocus("stats-artist-3")

        // Artists seen less often share a row of buttons.
        val button = moveTo("stats-artist-21", "stats-artist-22", "stats-artist-23", "stats-artist-24")
        device.pressDPadCenter()
        waitForText("Recommended Shows", ignoreCase = true)
        goBack()
        waitForFocus(button)
    }

    @Test
    fun theStatsLineupReachesATierWithNoNameStraightAhead() {
        launch(UITestFixtures.SCENARIO_LONE_ARTIST)
        moveTo("tv-tab-stats") { pressDPadRight() }
        waitForTag("stats-sample-artist")

        // The "Once" tier's only name is centered under the middle of the three in "Twice", so nothing is straight
        // below the first or the last of those.
        moveTo("stats-artist-20", "stats-artist-21", "stats-artist-22")
        moveTo("stats-artist-20") { pressDPadLeft() }
        device.pressDPadDown()
        waitForFocus("stats-artist-23")
        device.pressDPadUp()
        waitForFocus("stats-artist-21")
        moveTo("stats-artist-22") { pressDPadRight() }
        device.pressDPadDown()
        waitForFocus("stats-artist-23")
    }

    @Test
    fun aShowThatFailsToLoadOpensWithFocusOnTryAgain() {
        launch(UITestFixtures.SCENARIO_FAIL_SHOW_ONCE)
        waitForTag("show-show-2025-0")
        open("show-show-2025-0")
        waitForFocus("retry-load")
        device.pressDPadCenter()
        waitForFocusOnText("November 5, 2025")
    }

    /** Opens the Search tab and goes down to its box. The test types into that itself, with no keyboard on the screen. */
    private fun search(text: String) {
        moveTo("tv-tab-search") { pressDPadRight() }
        waitForText("Find an artist, a venue, a restaurant, a city or a year.")
        moveTo("search-box")
        composeRule.onNodeWithTag("search-box").performTextReplacement(text)
    }

    @Test
    fun searchFindsWhatTheAppHasScreensForAndBackReturnsFocusToAResult() {
        launch()
        search("sample")
        waitForTag("artist-sample-artist")
        open("venue-sample-hall")
        waitForFocusOnText("123 Music Street")
        goBack()
        waitForFocus("venue-sample-hall")

        // The places' tab hasn't been open, so nothing has loaded them yet.
        open("place-corner-pizza")
        waitForFocus("place-detail")
        goBack()
        waitForFocus("place-corner-pizza")

        // There are six shows, and room here for four.
        open("search-all-shows")
        waitForFocusOnText("sample")
        open("load-more")
        waitForFocus("show-show-2025-2")
        open("load-more")
        waitForFocus("show-show-2025-4")
        device.pressDPadCenter()
        waitForFocusOnText("November 5, 2025")
        goBack()
        waitForFocus("show-show-2025-4")
        goBack()
        waitForFocus("search-all-shows")

        // There's no screen for a video, so the posts are next.
        device.pressDPadDown()
        waitForFocus("post-post-0")
        open("podcast-podcast-0")
        waitForFocus("episode-play-pause")
        goBack()
        waitForFocus("podcast-podcast-0")
        assertTrue(composeRule.onAllNodesWithTag("video-video-0").fetchSemanticsNodes().isEmpty())

        goBack()
        waitForFocus("tv-tab-search")
        device.pressDPadDown()
        waitForFocus("search-box")
    }

    @Test
    fun searchOpensAPlaceAddedSinceThePlacesLoaded() {
        launch(fixtureScenario = UITestFixtures.SCENARIO_NEW_PLACE)
        moveTo("tv-tab-places") { pressDPadRight() }
        waitForTag("places-map")
        search("sample")
        waitForTag("artist-sample-artist")
        open("place-corner-pizza")
        waitForFocus("place-detail")
        waitForText("Get the square slice.")
        goBack()
        waitForFocus("place-corner-pizza")
    }

    @Test
    fun searchSaysWhenNothingMatches() {
        launch()
        search("sampel")
        waitForText("Nothing matches “sampel”. These are the closest names.")
        waitForTag("venue-sample-hall")

        composeRule.onNodeWithTag("search-box").performTextReplacement("nothing")
        waitForText("Nothing found for “nothing”. Try an artist, a venue, a restaurant, a city or a year.")
        assertTrue(composeRule.onAllNodesWithTag("venue-sample-hall").fetchSemanticsNodes().isEmpty())
        waitForFocus("search-box")
    }

    @Test
    fun aSearchThatFailsCanRetry() {
        launch(UITestFixtures.SCENARIO_FAIL_SEARCH_ONCE)
        search("sample")
        waitForTag("retry-load")
        open("retry-load")
        waitForTag("artist-sample-artist")
        waitForFocus("search-box")
    }

    @Test
    fun theKeyboardWaitsUntilTheSearchBoxIsSelected() {
        val keyboard = ApplicationProvider.getApplicationContext<Context>().getSystemService(InputMethodManager::class.java)
        launch()
        // The cursor doesn't keep Down and Up from leaving the box.
        search("sample")
        waitForTag("artist-sample-artist")
        device.pressDPadDown()
        waitForFocus("artist-sample-artist")
        device.pressDPadUp()
        waitForFocus("search-box")
        device.pressDPadUp()
        waitForFocus("tv-tab-search")
        device.pressDPadDown()
        waitForFocus("search-box")
        assertFalse(keyboard.isAcceptingText)

        device.pressDPadCenter()
        composeRule.waitUntil(10_000L) { keyboard.isAcceptingText }

        // One that's still opening on a slow device takes the next test's first press.
        composeRule.waitUntil(10_000L) { keyboardIsShown() }
        device.pressBack()
        composeRule.waitUntil(10_000L) { !keyboardIsShown() }
    }

    private fun keyboardIsShown(): Boolean {
        var shown = false
        checkNotNull(scenario).onActivity { activity ->
            shown = ViewCompat.getRootWindowInsets(activity.window.decorView)?.isVisible(WindowInsetsCompat.Type.ime()) == true
        }
        return shown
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
    fun backGoesUpToTheTabBarBeforeItLeavesTheApp() {
        launch()
        moveTo("tv-tab-history") { pressDPadRight() }
        waitForTag("show-show-2025-1")
        moveTo("show-show-2025-1")
        goBack()
        waitForFocus("tv-tab-history")

        // The list keeps its place.
        device.pressDPadDown()
        waitForFocus("show-show-2025-1")
        goBack()
        waitForFocus("tv-tab-history")

        device.pressBack()
        composeRule.waitUntil(10_000L) { scenario?.state?.isAtLeast(Lifecycle.State.STARTED) == false }
    }

    @Test
    fun theYearsOpenOnTheOneThatsChosen() {
        launch()
        moveTo("tv-tab-history") { pressDPadRight() }
        waitForTag("year-filter")
        open("year-filter")
        waitForFocus("year-option-2025")
        open("year-option-2019")
        waitForTag("show-show-2019-0")

        waitForFocus("year-filter")
        device.pressDPadCenter()
        waitForFocus("year-option-2019")
        composeRule.onNodeWithTag("year-option-2019").assertIsSelected()
        composeRule.onNodeWithTag("year-option-2025").assertIsNotSelected()
        device.pressBack()
        waitForFocus("year-filter")
    }

    @Test
    fun loadMoreMovesFocusToTheFirstNewRow() {
        launch()
        waitForTag("show-show-2025-0")
        // The list now goes back to this row when focus enters it from the tab bar.
        moveTo("show-show-2025-0")
        moveTo("tv-tab-shows") { pressDPadUp() }

        open("load-more")
        waitForFocus("show-show-2025-2")
        open("load-more")
        waitForFocus("show-show-2025-4")
        assertTrue(composeRule.onAllNodesWithTag("load-more").fetchSemanticsNodes().isEmpty())
        device.pressDPadUp()
        waitForFocus("show-show-2025-3")

        moveTo("tv-tab-shows") { pressDPadUp() }
        for ((tab, row) in listOf("podcast" to "podcast-podcast", "posts" to "post-post")) {
            moveTo("tv-tab-$tab") { pressDPadRight() }
            waitForTag("$row-0")
            open("load-more")
            waitForFocus("$row-2")
            moveTo("tv-tab-$tab") { pressDPadUp() }
        }
    }

    @Test
    fun aPageThatFailsToLoadIsAskedForAgainFromTheSameButton() {
        launch(UITestFixtures.SCENARIO_FAIL_NEXT_PAGE_ONCE)
        waitForTag("show-show-2025-0")
        open("load-more")
        waitForText("Try Again")
        waitForFocus("load-more")
        assertTrue(composeRule.onAllNodesWithTag("retry-load").fetchSemanticsNodes().isEmpty())

        device.pressDPadCenter()
        waitForFocus("show-show-2025-2")
    }

    /** What the app does when it comes back after a while. */
    private fun refresh() = runBlocking { ApplicationProvider.getApplicationContext<TvApplication>().freshnessPolicy.refresh() }

    @Test
    fun aRefreshThatFailsIsTriedAgainFromAboveTheRows() {
        launch(UITestFixtures.SCENARIO_FAIL_REFRESH_ONCE)
        waitForTag("show-show-2025-1")
        moveTo("show-show-2025-1")
        refresh()
        waitForTag("retry-load")
        goBack()
        waitForFocus("tv-tab-shows")
        device.pressDPadDown()
        waitForFocus("retry-load")
        device.pressDPadCenter()
        waitForFocus("show-show-2025-1")
        assertTrue(composeRule.onAllNodesWithTag("retry-load").fetchSemanticsNodes().isEmpty())

        device.pressDPadCenter()
        waitForFocusOnText("November 5, 2025")
        refresh()
        waitForTag("retry-load")
        device.pressDPadUp()
        waitForFocus("retry-load")
        device.pressDPadCenter()
        waitForFocusOnText("November 5, 2025")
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
        open("stop-playback")
        composeRule.waitUntil(10_000L) {
            composeRule.onAllNodesWithTag("tv-tab-now_playing").fetchSemanticsNodes().isEmpty()
        }
        waitForTag("podcast-podcast-0")
    }

    @Test
    fun aPhotoInAPostFitsTheScreen() {
        launch()
        moveTo("tv-tab-posts") { pressDPadRight() }
        waitForTag("post-post-0")
        open("load-more")
        waitForFocus("post-post-2")
        open("post-post-3")
        waitForFocusOnText("Records Worth Hearing 4")

        val photo = "post-block-7"
        moveTo(photo)
        assertTrue(nodeAllText(photo).contains("A record sleeve"))
        val node = composeRule.onNodeWithTag(photo).fetchSemanticsNode()
        val visible = node.boundsInRoot
        assertEquals("${node.size} is cut off at $visible", node.size.height.toFloat(), visible.height, 1f)
    }

    @Test
    fun nowPlayingScrollsWhenItDoesntFit() {
        launch()
        moveTo("tv-tab-podcast") { pressDPadRight() }
        waitForTag("podcast-podcast-0")
        open("load-more")
        waitForFocus("podcast-podcast-2")
        open("podcast-podcast-3")
        waitForFocus("episode-play-pause")
        device.pressDPadCenter()
        goBack()
        waitForFocus("podcast-podcast-3")
        goBack()
        waitForFocus("tv-tab-podcast")
        waitForTag("tv-tab-now_playing")
        moveTo("tv-tab-now_playing") { pressDPadRight() }

        moveTo("episode-play-pause")
        moveTo("stop-playback")
        val stop = composeRule.onNodeWithTag("stop-playback").fetchSemanticsNode()
        assertEquals("${stop.size} is cut off at ${stop.boundsInRoot}", stop.size.height.toFloat(), stop.boundsInRoot.height, 1f)
        device.pressDPadCenter()
        waitForFocus("tv-tab-podcast")
    }

    /** Checks the pixels of [text] for the contrast that WCAG asks for. */
    private fun assertReadable(text: String) {
        waitForText(text)
        val pixels = composeRule.onNodeWithText(text, useUnmergedTree = true).captureToImage().toPixelMap()
        val background = pixels[0, 0].luminance()
        var contrast = 1f
        for (y in 0 until pixels.height) {
            for (x in 0 until pixels.width) {
                val pixel = pixels[x, y].luminance()
                contrast = maxOf(contrast, (maxOf(pixel, background) + 0.05f) / (minOf(pixel, background) + 0.05f))
            }
        }
        assertTrue("\"$text\" is $contrast to 1 against what's behind it", contrast >= 4.5f)
    }

    @Test
    fun statsTotalsAreReadable() {
        launch()
        moveTo("tv-tab-stats") { pressDPadRight() }
        assertReadable("30")
    }

    @Test
    fun theNowPlayingTitleIsReadable() {
        launch()
        moveTo("tv-tab-podcast") { pressDPadRight() }
        waitForTag("podcast-podcast-0")
        open("podcast-podcast-0")
        waitForFocus("episode-play-pause")
        device.pressDPadCenter()
        goBack()
        waitForFocus("podcast-podcast-0")
        goBack()
        waitForTag("tv-tab-now_playing")
        moveTo("tv-tab-now_playing") { pressDPadRight() }
        waitForTag("stop-playback")
        assertReadable("Listening Notes 1")
    }

    @Test
    fun theHeadingOfAFailedScreenIsReadable() {
        launch(UITestFixtures.SCENARIO_GRAPHQL_ERROR)
        assertReadable("Couldn’t Load")
    }

    @Test
    fun theTitleOfAVideoInAPostIsReadable() {
        launch()
        moveTo("tv-tab-posts") { pressDPadRight() }
        waitForTag("post-post-0")
        open("load-more")
        waitForFocus("post-post-2")
        open("post-post-3")
        waitForFocusOnText("Records Worth Hearing 4")
        moveTo("post-block-8")
        assertReadable("Sample Artist — A Long Song Title, Live at Sample Hall")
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

        waitForTag("post-block-0")
        val listNode = composeRule.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.CollectionInfo))
        listNode.performScrollToNode(hasText("side A\nside B"))
        composeRule.onNodeWithText("side A\nside B").assertIsDisplayed()
        listNode.performScrollToNode(hasText("2. The encore", substring = true))
        listNode.performScrollToNode(hasText("Original pressing", substring = true))
        listNode.performScrollToNode(hasText("Tape", substring = true))
    }
}
