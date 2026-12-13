package com.highforthis.core

import com.highforthis.core.api.CachePolicy
import com.highforthis.core.model.QueryState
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
class QueryStateTests {
    @Test
    fun returningToLoadedQueryDoesNotRefetch() =
        runTest {
            var calls = 0
            val state =
                QueryState<String, String> { q, _ ->
                    calls += 1
                    "value-$q"
                }

            state.load("a")
            state.load("a")
            assertEquals(1, calls)
            assertEquals("value-a", state.data)
        }

    @Test
    fun failedRefreshPreservesExistingDataAndExposesError() =
        runTest {
            var fail = false
            val state =
                QueryState<String, String> { q, _ ->
                    if (fail) throw IllegalStateException("offline")
                    "value-$q"
                }

            state.load("a")
            fail = true
            state.load("a", refresh = true)
            assertEquals("value-a", state.data)
            assertNotNull(state.error)
            assertEquals("offline", state.error?.message)
        }

    @Test
    fun replacementQueryDiscardsLateResponseAndStaleError() =
        runTest {
            val gateA = CompletableDeferred<String>()
            val gateB = CompletableDeferred<String>()
            val state =
                QueryState<String, String> { q, _ ->
                    if (q == "a") gateA.await() else gateB.await()
                }

            val jobA = launch { state.load("a") }
            advanceUntilIdle()
            val jobB = launch { state.load("b") }
            advanceUntilIdle()

            gateB.complete("B-data")
            advanceUntilIdle()
            gateA.completeExceptionally(IllegalStateException("stale failure"))
            advanceUntilIdle()

            jobA.join()
            jobB.join()
            assertEquals("B-data", state.data)
            assertNull(state.error)
        }

    @Test
    fun completedInitialLoadSurvivesCancelledRefresh() =
        runTest {
            val initialGate = CompletableDeferred<String>()
            val refreshGate = CompletableDeferred<String>()
            val state =
                QueryState<String, String> { _, policy ->
                    if (policy == CachePolicy.CACHE_FIRST) initialGate.await() else refreshGate.await()
                }

            val jobInitial = launch { state.load("a", refresh = false) }
            advanceUntilIdle()
            val jobRefresh = launch { state.load("a", refresh = true) }
            advanceUntilIdle()

            initialGate.complete("initial-data")
            advanceUntilIdle()
            assertTrue(state.isLoading)

            jobRefresh.cancel()
            advanceUntilIdle()
            jobInitial.join()

            assertFalse(state.isLoading)
            assertEquals("initial-data", state.data)
            assertNull(state.error)
        }

    @Test
    fun cancelledRefreshPreservesPreviousError() =
        runTest {
            var block = false
            val gate = CompletableDeferred<String>()
            val state =
                QueryState<String, String> { _, _ ->
                    if (block) gate.await() else throw IllegalStateException("server down")
                }

            state.load("a")
            assertEquals("server down", state.error?.message)

            block = true
            val refreshJob = launch { state.load("a", refresh = true) }
            advanceUntilIdle()
            assertNull(state.error)
            refreshJob.cancel()
            advanceUntilIdle()
            refreshJob.join()
            assertEquals("server down", state.error?.message)
        }

    @Test
    fun returningAfterCancelledGenerationRefreshRetriesTheNetwork() =
        runTest {
            val policies = mutableListOf<CachePolicy>()
            val state =
                QueryState<String, String> { _, policy ->
                    policies.add(policy)
                    if (policies.size == 2) awaitCancellation()
                    "result-${policies.size}"
                }

            state.load("a", generation = 0)
            val leavingScreen = launch { state.load("a", generation = 1) }
            advanceUntilIdle()
            leavingScreen.cancelAndJoin()
            state.load("a", generation = 1)

            assertEquals(listOf(CachePolicy.CACHE_FIRST, CachePolicy.NETWORK_ONLY, CachePolicy.NETWORK_ONLY), policies)
            assertEquals("result-3", state.data)
        }

    @Test
    fun retainedQueryRefreshesWhenLoadedInALaterGeneration() =
        runTest {
            val seenPolicies = mutableListOf<CachePolicy>()
            val state =
                QueryState<String, String> { q, policy ->
                    seenPolicies.add(policy)
                    "value-$q-${seenPolicies.size}"
                }

            state.load("a", generation = 0)
            state.load("a", generation = 0)
            assertEquals(listOf(CachePolicy.CACHE_FIRST), seenPolicies)

            // The generation moved on while the screen was off screen: the next load refreshes once.
            state.load("a", generation = 1)
            state.load("a", generation = 1)
            assertEquals(listOf(CachePolicy.CACHE_FIRST, CachePolicy.NETWORK_ONLY), seenPolicies)
            assertEquals("value-a-2", state.data)
        }
}
