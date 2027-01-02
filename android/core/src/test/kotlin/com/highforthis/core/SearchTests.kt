package com.highforthis.core

import com.apollographql.apollo.api.Optional
import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.Feeds
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.LiveSearch
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchGroup
import com.highforthis.core.model.SearchKind
import com.highforthis.core.model.SearchMatches
import com.highforthis.core.model.SearchResult
import com.highforthis.core.model.searchPageQuery
import com.highforthis.core.model.searchPreviewQuery
import java.io.IOException
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SearchTests {
    private fun matches(
        name: String,
        isFuzzy: Boolean = false,
    ): SearchMatches {
        val artist = SearchResult.Artist(id = name, slug = name, name = name, artwork = null)
        return SearchMatches(isFuzzy, listOf(SearchGroup(SearchKind.ARTISTS, count = 1, results = listOf(artist))))
    }

    private fun LiveSearch.names(): List<String>? =
        state.value.matches
            ?.groups
            ?.flatMap { it.results }
            ?.map { it.id }

    // What it asks for

    @Test
    fun aSearchAsksForAFewOfTheKindsTheDeviceShows() {
        val query = searchPreviewQuery("wilco", includeVideos = false)

        assertEquals("wilco", query.query)
        assertEquals(setOf(4), setOf(query.artists, query.venues, query.establishments, query.shows, query.posts, query.podcasts))
        assertFalse(query.includeVideos)
        assertEquals(0, query.videos)
        assertEquals(Optional.Absent, query.after)
    }

    @Test
    fun viewAllAsksForAPageOfOneKindAndNoneOfTheOthers() {
        val filter = SearchFilter("wilco", SearchKind.SHOWS)
        val query = searchPageQuery(filter, after = "cursor", includeVideos = true)

        assertTrue(query.includeVideos)
        assertFalse(searchPageQuery(filter, after = "cursor", includeVideos = false).includeVideos)

        assertEquals(20, query.shows)
        assertEquals(setOf(0), setOf(query.artists, query.venues, query.establishments, query.videos, query.posts, query.podcasts))
        assertEquals(Optional.present("cursor"), query.after)
    }

    // What it found, through the same client and cache as the apps

    @Test
    fun everyKindIsListedInTheWebsitesOrder() =
        runTest {
            val search = LiveSearch.of(UITestFixtures.client(UITestFixtures.SCENARIO_NORMAL))
            search.type("sample")

            val found = checkNotNull(search.state.value.matches)
            assertFalse(found.isFuzzy)
            assertEquals(SearchKind.entries, found.groups.map { it.kind })
            assertEquals(listOf(1, 1, 1, 6, 1, 2, 1), found.groups.map { it.count })
            // Only the kind that has more than it showed links to the rest.
            assertEquals(listOf(SearchKind.SHOWS), found.groups.filter { it.hasMore }.map { it.kind })
            assertEquals(
                SearchResult.Venue(id = "venue", slug = "sample-hall", name = "Sample Hall", place = "Brooklyn, NY"),
                found.groups[1].results.single(),
            )
            // With all that its sheet says, which the search has no other request for
            val place = (found.groups[2].results.single() as SearchResult.Place).place
            assertEquals("Corner Pizza", place.title)
            assertEquals("Get the square slice.", place.description)
            assertEquals("Pizza", place.cuisine?.name)
        }

    @Test
    fun onlyTheKindsThatFoundSomethingAreListed() =
        runTest {
            val search = LiveSearch.of(UITestFixtures.client(UITestFixtures.SCENARIO_NORMAL), includeVideos = false)

            search.type("sampel")
            val closest = checkNotNull(search.state.value.matches)
            assertTrue(closest.isFuzzy)
            assertEquals(listOf(SearchKind.ARTISTS, SearchKind.VENUES), closest.groups.map { it.kind })

            search.type("nothing")
            assertEquals(SearchMatches(isFuzzy = false, groups = emptyList()), search.state.value.matches)
        }

    @Test
    fun viewAllLoadsEveryPageOfItsKind() =
        runTest {
            val feed = Feeds.search(UITestFixtures.client(UITestFixtures.SCENARIO_NORMAL))

            feed.load(SearchFilter("sample", SearchKind.SHOWS))
            assertEquals(listOf("show-2025-0", "show-2025-1"), feed.items.map { it.id })
            feed.loadMore()
            feed.loadMore()
            assertEquals(6, feed.items.size)
            assertFalse(feed.hasNextPage)
        }

    // Searching as the reader types

    @Test
    fun aLetterTypedDuringThePauseCancelsTheSearchBeforeIt() =
        runTest {
            val asked = mutableListOf<String>()
            val search =
                LiveSearch { text, _ ->
                    asked.add(text)
                    matches(text)
                }

            val first = launch { search.type("w") }
            advanceTimeBy(LiveSearch.TYPING_PAUSE - 1.milliseconds)
            // As `collectLatest` does when the text changes
            first.cancelAndJoin()
            val second = launch { search.type("wi") }
            advanceTimeBy(LiveSearch.TYPING_PAUSE)
            assertTrue(asked.isEmpty())
            assertTrue(search.state.value.isLoading)
            second.join()

            assertEquals(listOf("wi"), asked)
            assertEquals(listOf("wi"), search.names())
            assertFalse(search.state.value.isLoading)
            assertNull(search.state.value.error)
        }

    @Test
    fun aLateAnswerToEarlierLettersIsDropped() =
        runTest {
            val slow = CompletableDeferred<SearchMatches>()
            val search = LiveSearch { text, _ -> if (text == "wil") slow.await() else matches(text) }

            val first = launch { search.type("wil") }
            advanceUntilIdle()
            search.type("wilco")
            slow.complete(matches("wil"))
            first.join()

            assertEquals("wilco", search.state.value.text)
            assertEquals(listOf("wilco"), search.names())
        }

    @Test
    fun whatItFoundStaysUpUntilTheNextAnswer() =
        runTest {
            val slow = CompletableDeferred<SearchMatches>()
            val search = LiveSearch { text, _ -> if (text == "wilco") slow.await() else matches(text) }

            search.type("wilc")
            val next = launch { search.type("wilco") }
            advanceUntilIdle()
            assertTrue(search.state.value.isLoading)
            assertEquals("wilc", search.state.value.text)
            assertEquals(listOf("wilc"), search.names())

            slow.complete(matches("wilco"))
            next.join()
            assertEquals("wilco", search.state.value.text)
            assertEquals(listOf("wilco"), search.names())
        }

    @Test
    fun goingBackToWhatsOnTheScreenDropsTheSearchThatHadStarted() =
        runTest {
            val slow = CompletableDeferred<SearchMatches>()
            val asked = mutableListOf<String>()
            val search =
                LiveSearch { text, _ ->
                    asked.add(text)
                    if (text == "wilcox") slow.await() else matches(text)
                }

            search.type("wilco")
            val mistyped = launch { search.type("wilcox") }
            advanceUntilIdle()
            search.type("wilco ")
            assertFalse(search.state.value.isLoading)
            slow.complete(matches("wilcox"))
            mistyped.join()

            // The space at the end isn't part of what to search for, so it's still the first answer.
            assertEquals(listOf("wilco", "wilcox"), asked)
            assertEquals(listOf("wilco"), search.names())
        }

    @Test
    fun anEmptyBoxFindsNothingAndAsksForNothing() =
        runTest {
            var requests = 0
            val search =
                LiveSearch { text, _ ->
                    requests += 1
                    matches(text)
                }

            for (typed in listOf("", "   ")) {
                requests = 0
                search.type("wilco")
                search.type(typed)
                search.reload(typed)

                assertEquals(1, requests)
                assertNull(search.state.value.matches)
                assertEquals("", search.state.value.text)
            }
        }

    @Test
    fun aFailureReplacesTheResultsForOtherLettersAndCanBeRetried() =
        runTest {
            var fails = false
            val policies = mutableListOf<CachePolicy>()
            val search =
                LiveSearch { text, policy ->
                    policies.add(policy)
                    if (fails) throw IOException("Offline")
                    matches(text)
                }

            search.type("wilc")
            fails = true
            search.type("wilco")
            assertNull(search.state.value.matches)
            assertEquals(
                "Offline",
                search.state.value.error
                    ?.message,
            )

            fails = false
            search.reload("wilco")
            assertNull(search.state.value.error)
            assertEquals(listOf("wilco"), search.names())
            assertEquals(listOf(CachePolicy.CACHE_FIRST, CachePolicy.CACHE_FIRST, CachePolicy.NETWORK_ONLY), policies)
        }

    @Test
    fun aFailedRefreshKeepsTheResultsItWasRefreshing() =
        runTest {
            var fails = false
            val search =
                LiveSearch { text, _ ->
                    if (fails) throw IOException("Offline")
                    matches(text)
                }

            search.type("wilco")
            fails = true
            search.reload("wilco")

            assertEquals(listOf("wilco"), search.names())
            assertEquals(
                "Offline",
                search.state.value.error
                    ?.message,
            )
        }

    @Test
    fun comingBackToTheScreenAsksAgainOnlyOnceTheAppHasBeenAway() =
        runTest {
            val policies = mutableListOf<CachePolicy>()
            val search =
                LiveSearch { text, policy ->
                    policies.add(policy)
                    matches(text)
                }

            search.type("wilco", generation = 0)
            search.type("wilco", generation = 0)
            assertEquals(listOf(CachePolicy.CACHE_FIRST), policies)

            // There's no typing to wait for, so it asks at once.
            val back = launch { search.type("wilco", generation = 1) }
            runCurrent()
            assertEquals(listOf(CachePolicy.CACHE_FIRST, CachePolicy.NETWORK_ONLY), policies)
            back.join()
            search.type("wilco", generation = 1)
            assertEquals(2, policies.size)
        }
}
