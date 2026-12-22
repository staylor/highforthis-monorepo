package com.highforthis.core

import com.highforthis.core.api.CachePolicy
import com.highforthis.core.model.CursorFeed
import com.highforthis.core.model.FeedPage
import com.highforthis.core.model.PaginationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class CursorFeedTests {
    private data class Item(
        val id: String,
        val label: String,
    )

    @Test
    fun deduplicatesWithinAndAcrossPagesAndPropagatesNetworkPolicy() =
        runTest {
            val seenPolicies = mutableListOf<CachePolicy>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, policy ->
                    seenPolicies.add(policy)
                    when (cursor) {
                        null -> {
                            FeedPage(
                                items = listOf(Item("1", "a"), Item("1", "dup"), Item("2", "b")),
                                endCursor = "c1",
                                hasNextPage = true,
                                years = listOf(2022, 2025, 2025, 2020),
                            )
                        }

                        "c1" -> {
                            FeedPage(
                                items = listOf(Item("2", "dup-prev"), Item("3", "c")),
                                endCursor = null,
                                hasNextPage = false,
                            )
                        }

                        else -> {
                            error("unexpected cursor $cursor")
                        }
                    }
                }

            feed.load("all", refresh = true)
            assertEquals(listOf("1", "2"), feed.items.map { it.id })
            assertEquals(listOf(2025, 2022, 2020), feed.years)

            feed.loadMore()
            assertEquals(listOf("1", "2", "3"), feed.items.map { it.id })
            assertEquals(listOf(CachePolicy.NETWORK_ONLY, CachePolicy.NETWORK_ONLY), seenPolicies)
            assertFalse(feed.hasNextPage)
        }

    @Test
    fun filterSwitchPreservesYearsAndDiscardsStaleResponses() =
        runTest {
            val firstGate = CompletableDeferred<FeedPage<Item>>()
            val secondGate = CompletableDeferred<FeedPage<Item>>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { filter, _, _ ->
                    if (filter == "a") firstGate.await() else secondGate.await()
                }

            val jobA = launch { feed.load("a") }
            advanceUntilIdle()
            val jobB = launch { feed.load("b") }
            advanceUntilIdle()

            secondGate.complete(FeedPage(items = listOf(Item("b1", "B")), years = listOf(2025, 2024)))
            advanceUntilIdle()
            firstGate.complete(FeedPage(items = listOf(Item("a1", "A")), years = listOf(1999)))
            advanceUntilIdle()

            jobA.join()
            jobB.join()
            assertEquals(listOf("b1"), feed.items.map { it.id })
            assertEquals(listOf(2025, 2024), feed.years)
        }

    @Test
    fun repeatedOrMissingCursorRaisesPaginationExceptionWithoutDroppingItems() =
        runTest {
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, policy ->
                    when (cursor) {
                        null -> {
                            FeedPage(items = listOf(Item("1", "one")), endCursor = "c1", hasNextPage = true)
                        }

                        "c1" -> {
                            val cached = policy == CachePolicy.CACHE_FIRST
                            FeedPage(items = listOf(Item("2", "two")), endCursor = "c1", hasNextPage = cached)
                        }

                        else -> {
                            error("unexpected")
                        }
                    }
                }

            feed.load("all")
            feed.loadMore()
            assertTrue(feed.error is PaginationException)
            assertEquals(listOf("1"), feed.items.map { it.id })
            feed.retry()
            assertNull(feed.error)
            assertEquals(listOf("1", "2"), feed.items.map { it.id })

            val missingCursorFeed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, _, _ ->
                    FeedPage(items = listOf(Item("1", "one")), endCursor = null, hasNextPage = true)
                }
            missingCursorFeed.load("all")
            assertTrue(missingCursorFeed.error is PaginationException)
        }

    @Test
    fun retryReplaysFailedRefreshAndFailedNextPage() =
        runTest {
            var failNext = true
            val requests = mutableListOf<Pair<String?, CachePolicy>>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, policy ->
                    requests.add(cursor to policy)
                    if (cursor == null && policy == CachePolicy.NETWORK_ONLY && failNext) {
                        failNext = false
                        throw IllegalStateException("refresh failed")
                    }
                    if (cursor == "c1" && failNext) {
                        failNext = false
                        throw IllegalStateException("page 2 failed")
                    }
                    if (cursor == null) {
                        FeedPage(items = listOf(Item("1", "one")), endCursor = "c1", hasNextPage = true)
                    } else {
                        FeedPage(items = listOf(Item("2", "two")), endCursor = null, hasNextPage = false)
                    }
                }

            feed.load("all")
            assertEquals(listOf("1"), feed.items.map { it.id })

            feed.load("all", refresh = true)
            assertNotNull(feed.error)
            assertEquals(listOf("1"), feed.items.map { it.id })

            feed.retry()
            assertNull(feed.error)
            assertEquals(null to CachePolicy.NETWORK_ONLY, requests.last())

            failNext = true
            feed.loadMore()
            assertNotNull(feed.error)
            feed.retry()
            assertNull(feed.error)
            assertEquals(listOf("1", "2"), feed.items.map { it.id })
        }

    @Test
    fun aFailedNextPageIsToldApartFromAFailedRefresh() =
        runTest {
            var lastPolicy: CachePolicy? = null
            var respond: suspend (cursor: String?) -> FeedPage<Item> = { throw IllegalStateException("offline") }
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, policy ->
                    lastPolicy = policy
                    respond(cursor)
                }
            val firstPage = FeedPage(items = listOf(Item("1", "one")), endCursor = "c1", hasNextPage = true)

            feed.load("all")
            assertNotNull(feed.error)
            assertFalse(feed.state.value.nextPageFailed)

            respond = { cursor -> if (cursor == null) firstPage else throw IllegalStateException("offline") }
            feed.retry()
            assertFalse(feed.state.value.nextPageFailed)
            feed.loadMore()
            assertTrue(feed.state.value.nextPageFailed)

            // It isn't failed while it's asked for again, and is once more if that's given up.
            respond = { awaitCancellation() }
            val retry = launch { feed.retry() }
            advanceUntilIdle()
            assertTrue(feed.isLoadingMore)
            assertFalse(feed.state.value.nextPageFailed)
            retry.cancelAndJoin()
            assertNotNull(feed.error)
            assertTrue(feed.state.value.nextPageFailed)

            respond = { throw IllegalStateException("offline") }
            feed.load("all", refresh = true)
            assertNotNull(feed.error)
            assertFalse(feed.state.value.nextPageFailed)

            // Asking for more must not replay a failed refresh.
            var calledOnLoadMore = false
            respond = {
                calledOnLoadMore = true
                firstPage
            }
            feed.loadMore()
            assertFalse(calledOnLoadMore)
            assertNotNull(feed.error)
            assertFalse(feed.state.value.nextPageFailed)

            // A page that repeats its cursor
            respond = { firstPage }
            feed.retry()
            assertNull(feed.error)
            feed.loadMore()
            assertTrue(feed.error is PaginationException)
            assertTrue(feed.state.value.nextPageFailed)

            respond = { FeedPage(items = listOf(Item("2", "two")), endCursor = "c2", hasNextPage = true) }
            feed.retry()
            assertEquals(listOf("1", "2"), feed.items.map { it.id })
            assertFalse(feed.state.value.nextPageFailed)

            // Asking for more asks again for a page that failed, bypassing the cache.
            respond = { throw IllegalStateException("offline") }
            feed.loadMore()
            assertTrue(feed.state.value.nextPageFailed)
            respond = { FeedPage(items = listOf(Item("3", "three"))) }
            feed.loadMore()
            assertEquals(CachePolicy.NETWORK_ONLY, lastPolicy)
            assertEquals(listOf("1", "2", "3"), feed.items.map { it.id })
            assertFalse(feed.state.value.nextPageFailed)
        }

    @Test
    fun aRefreshBringsBackAsManyPagesAsWereLoaded() =
        runTest {
            var pageCount = 4
            var failsAt: String? = null
            val requests = mutableListOf<String?>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { filter, cursor, _ ->
                    requests.add(cursor)
                    if (cursor == failsAt && cursor != null) throw IllegalStateException("offline")
                    val page = cursor?.toInt() ?: 0
                    FeedPage(
                        items = listOf(Item("$filter$page", "item")),
                        endCursor = "${page + 1}",
                        hasNextPage = page + 1 < pageCount,
                        years = if (page == 0) listOf(2025) else null,
                    )
                }

            suspend fun refresh(generation: Int): List<String> {
                requests.clear()
                feed.load("a", generation = generation)
                return feed.items.map { it.id }
            }

            feed.load("a", generation = 0)
            feed.loadMore()
            feed.loadMore()
            assertEquals(listOf("a0", "a1", "a2"), refresh(generation = 1))
            assertEquals(listOf(null, "1", "2"), requests)
            assertEquals(listOf(2025), feed.years)

            // One page that fails is a failed refresh, which leaves the list as it was.
            failsAt = "1"
            assertEquals(listOf("a0", "a1", "a2"), refresh(generation = 2))
            assertNotNull(feed.error)
            assertFalse(feed.state.value.nextPageFailed)
            failsAt = null
            feed.retry()
            assertNull(feed.error)
            assertEquals(3, feed.items.size)

            // The rest is still there to load, until the list has become shorter.
            feed.loadMore()
            assertEquals(listOf("a0", "a1", "a2", "a3"), feed.items.map { it.id })
            pageCount = 2
            assertEquals(listOf("a0", "a1"), refresh(generation = 3))
            assertEquals(listOf(null, "1"), requests)
            assertFalse(feed.hasNextPage)

            // Another filter starts from its first page.
            requests.clear()
            feed.load("b", generation = 4)
            assertEquals(listOf<String?>(null), requests)
        }

    @Test
    fun refreshStopsOnEmptyOrRepeatedCursorAndRaisesPaginationException() =
        runTest {
            val requests = mutableListOf<String?>()
            var mode = "normal"
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, _ ->
                    requests.add(cursor)
                    when (mode) {
                        "normal" -> {
                            val page = cursor?.toInt() ?: 0
                            FeedPage(
                                items = listOf(Item("item-$page", "item")),
                                endCursor = "${page + 1}",
                                hasNextPage = page < 3,
                            )
                        }

                        "empty" -> {
                            FeedPage(items = listOf(Item("bad-0", "bad")), endCursor = "", hasNextPage = true)
                        }

                        "repeat-immediate" -> {
                            FeedPage(items = listOf(Item("bad-${cursor ?: "0"}", "bad")), endCursor = "c1", hasNextPage = true)
                        }

                        "repeat-cycle" -> {
                            val next =
                                when (cursor) {
                                    null -> "c1"
                                    "c1" -> "c2"
                                    else -> "c1"
                                }
                            FeedPage(items = listOf(Item("cycle-${cursor ?: "0"}", "cycle")), endCursor = next, hasNextPage = true)
                        }

                        else -> {
                            error("unexpected mode $mode")
                        }
                    }
                }

            // Load 4 pages so a refresh will ask for up to 4 pages.
            feed.load("all")
            repeat(3) { feed.loadMore() }
            assertEquals(listOf("item-0", "item-1", "item-2", "item-3"), feed.items.map { it.id })

            mode = "empty"
            requests.clear()
            feed.load("all", refresh = true)
            assertEquals(listOf<String?>(null), requests)
            assertTrue(feed.error is PaginationException)
            assertFalse(feed.state.value.nextPageFailed)
            assertEquals(listOf("item-0", "item-1", "item-2", "item-3"), feed.items.map { it.id })

            mode = "repeat-immediate"
            requests.clear()
            feed.load("all", refresh = true)
            assertEquals(listOf(null, "c1"), requests)
            assertTrue(feed.error is PaginationException)
            assertFalse(feed.state.value.nextPageFailed)
            assertEquals(listOf("item-0", "item-1", "item-2", "item-3"), feed.items.map { it.id })

            mode = "repeat-cycle"
            requests.clear()
            feed.load("all", refresh = true)
            assertEquals(listOf(null, "c1", "c2"), requests)
            assertTrue(feed.error is PaginationException)
            assertFalse(feed.state.value.nextPageFailed)
            assertEquals(listOf("item-0", "item-1", "item-2", "item-3"), feed.items.map { it.id })
        }

    @Test
    fun completedInitialPageSurvivesCancelledRefresh() =
        runTest {
            val initialGate = CompletableDeferred<FeedPage<Item>>()
            val refreshGate = CompletableDeferred<FeedPage<Item>>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, _, policy ->
                    if (policy == CachePolicy.CACHE_FIRST) initialGate.await() else refreshGate.await()
                }

            val initialJob = launch { feed.load("all", refresh = false) }
            advanceUntilIdle()
            val refreshJob = launch { feed.load("all", refresh = true) }
            advanceUntilIdle()

            initialGate.complete(FeedPage(items = listOf(Item("1", "initial"))))
            advanceUntilIdle()
            assertTrue(feed.isLoading)

            refreshJob.cancel()
            advanceUntilIdle()
            initialJob.join()

            assertFalse(feed.isLoading)
            assertEquals(listOf("1"), feed.items.map { it.id })
            assertNull(feed.error)
        }

    @Test
    fun concurrentLoadMoreCoalescesAndRefreshCanEmptyItemsAndYears() =
        runTest {
            val page2Gate = CompletableDeferred<FeedPage<Item>>()
            var page2Calls = 0
            var returnEmpty = false
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, _ ->
                    if (returnEmpty) {
                        FeedPage(items = emptyList(), endCursor = null, hasNextPage = false, years = emptyList())
                    } else if (cursor == null) {
                        FeedPage(items = listOf(Item("1", "one")), endCursor = "c1", hasNextPage = true, years = listOf(2025))
                    } else {
                        page2Calls += 1
                        page2Gate.await()
                    }
                }

            feed.load("all")
            val j1 = launch { feed.loadMore() }
            val j2 = launch { feed.loadMore() }
            advanceUntilIdle()
            assertEquals(1, page2Calls)
            page2Gate.complete(FeedPage(items = listOf(Item("2", "two"))))
            j1.join()
            j2.join()
            assertEquals(listOf("1", "2"), feed.items.map { it.id })

            returnEmpty = true
            feed.load("all", refresh = true)
            assertTrue(feed.items.isEmpty())
            assertTrue(feed.years.isEmpty())
        }

    @Test
    fun cancelledRetryOrRefreshPreservesPriorErrorAndIsLoadingMore() =
        runTest {
            var shouldFail = true
            val gate = CompletableDeferred<FeedPage<Item>>()
            var blockOnGate = false
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, cursor, _ ->
                    if (blockOnGate) {
                        gate.await()
                    } else if (shouldFail) {
                        throw IllegalStateException("initial failure")
                    } else if (cursor == null) {
                        FeedPage(items = listOf(Item("1", "one")), endCursor = "c1", hasNextPage = true)
                    } else {
                        gate.await()
                    }
                }

            feed.load("all")
            assertNotNull(feed.error)
            assertFalse(feed.hasLoaded)

            // Start retry, then cancel it -> prior error must remain visible
            blockOnGate = true
            val retryJob = launch { feed.retry() }
            advanceUntilIdle()
            assertNull(feed.error)
            assertTrue(feed.isLoading)
            retryJob.cancel()
            advanceUntilIdle()
            retryJob.join()
            assertFalse(feed.isLoading)
            assertEquals("initial failure", feed.error?.message)

            // Succeed initial load, then overlap loadMore() with a cancelled refresh
            blockOnGate = false
            shouldFail = false
            feed.load("all", refresh = true)
            assertEquals(listOf("1"), feed.items.map { it.id })

            val moreJob = launch { feed.loadMore() }
            advanceUntilIdle()
            assertTrue(feed.isLoadingMore)

            blockOnGate = true
            val refreshJob = launch { feed.load("all", refresh = true) }
            advanceUntilIdle()
            refreshJob.cancel()
            advanceUntilIdle()
            refreshJob.join()
            assertTrue(feed.isLoadingMore)

            gate.complete(FeedPage(items = listOf(Item("2", "two")), endCursor = null, hasNextPage = false))
            advanceUntilIdle()
            moreJob.join()
            assertFalse(feed.isLoadingMore)
            assertEquals(listOf("1", "2"), feed.items.map { it.id })
        }

    @Test
    fun returningAfterCancelledGenerationRefreshRetriesTheFirstPage() =
        runTest {
            val policies = mutableListOf<CachePolicy>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, _, policy ->
                    policies.add(policy)
                    if (policies.size == 2) awaitCancellation()
                    FeedPage(items = listOf(Item("${policies.size}", "item")))
                }

            feed.load("all", generation = 0)
            val leavingScreen = launch { feed.load("all", generation = 1) }
            advanceUntilIdle()
            leavingScreen.cancelAndJoin()
            feed.load("all", generation = 1)

            assertEquals(listOf(CachePolicy.CACHE_FIRST, CachePolicy.NETWORK_ONLY, CachePolicy.NETWORK_ONLY), policies)
            assertEquals(listOf("3"), feed.items.map { it.id })
        }

    @Test
    fun retainedFeedRefreshesWhenLoadedInALaterGeneration() =
        runTest {
            val seenPolicies = mutableListOf<CachePolicy>()
            val feed =
                CursorFeed<String, Item>(idOf = { it.id }) { _, _, policy ->
                    seenPolicies.add(policy)
                    FeedPage(items = listOf(Item("${seenPolicies.size}", "item")))
                }

            // The first load in a generation reads through the cache, and loading again is a no-op.
            feed.load("all", generation = 0)
            feed.load("all", generation = 0)
            assertEquals(listOf(CachePolicy.CACHE_FIRST), seenPolicies)

            // The generation moved on while the feed's screen was off screen: the next load refreshes once.
            feed.load("all", generation = 1)
            feed.load("all", generation = 1)
            assertEquals(listOf(CachePolicy.CACHE_FIRST, CachePolicy.NETWORK_ONLY), seenPolicies)
            assertEquals(listOf("2"), feed.items.map { it.id })

            // A load without a generation neither refreshes nor forgets the generation.
            feed.load("all")
            feed.load("all", generation = 1)
            assertEquals(2, seenPolicies.size)
        }
}
