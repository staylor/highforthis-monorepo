package com.highforthis.core

import com.highforthis.core.model.FreshnessPolicy
import java.time.Instant
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

class FreshnessPolicyTests {
    @Test
    fun coldLaunchAndShortAbsenceDoNotInvalidateCache() =
        runTest {
            var nanos = 0L
            var now = Instant.parse("2026-11-05T15:00:00Z")
            var cleared = 0
            val policy =
                FreshnessPolicy(
                    staleAfter = 15.minutes,
                    monotonicNanos = { nanos },
                    clockNow = { now },
                    clearCache = { cleared += 1 },
                )

            policy.markActive()
            assertEquals(0, cleared)
            assertEquals(0, policy.generation.value)

            policy.markAway()
            nanos += 14.minutes.inWholeNanoseconds
            now = now.plusSeconds(14 * 60)
            policy.markActive()
            assertEquals(0, cleared)
            assertEquals(0, policy.generation.value)
        }

    @Test
    fun fifteenMinutesFromFirstAwayClearsCacheAndBumpsGeneration() =
        runTest {
            var nanos = 0L
            var now = Instant.parse("2026-11-05T15:00:00Z")
            var cleared = 0
            val policy =
                FreshnessPolicy(
                    staleAfter = 15.minutes,
                    monotonicNanos = { nanos },
                    clockNow = { now },
                    clearCache = { cleared += 1 },
                )

            policy.markAway()
            nanos += 10.minutes.inWholeNanoseconds
            // A second inactive transition must not reset the timer.
            policy.markAway()
            nanos += 5.minutes.inWholeNanoseconds
            now = now.plusSeconds(15 * 60)
            policy.markActive()

            assertEquals(1, cleared)
            assertEquals(1, policy.generation.value)
        }

    @Test
    fun crossingNewYorkMidnightInvalidatesEvenAfterThirtySeconds() =
        runTest {
            var nanos = 0L
            // 2026-11-05 23:59:45 EST (UTC-5)
            var now = Instant.parse("2026-11-06T04:59:45Z")
            var cleared = 0
            val policy =
                FreshnessPolicy(
                    staleAfter = 15.minutes,
                    monotonicNanos = { nanos },
                    clockNow = { now },
                    clearCache = { cleared += 1 },
                )

            policy.markAway()
            nanos += 30.seconds.inWholeNanoseconds
            now = now.plusSeconds(30)
            policy.markActive()

            assertEquals(1, cleared)
            assertEquals(1, policy.generation.value)
        }

    @Test
    fun askingToRefreshClearsCacheHoweverRecentItIs() =
        runTest {
            var cleared = 0
            val policy = FreshnessPolicy(clearCache = { cleared += 1 })

            policy.refresh()

            assertEquals(1, cleared)
            assertEquals(1, policy.generation.value)
        }

    @Test
    fun cacheClearFailureStillBumpsGeneration() =
        runTest {
            var nanos = 0L
            var errorCaught = false
            val policy =
                FreshnessPolicy(
                    staleAfter = 15.minutes,
                    monotonicNanos = { nanos },
                    clockNow = { Instant.parse("2026-11-05T15:00:00Z") },
                    clearCache = { throw IllegalStateException("cache failure") },
                    onClearCacheError = { errorCaught = true },
                )

            policy.markAway()
            nanos += 16.minutes.inWholeNanoseconds
            policy.markActive()

            assertEquals(true, errorCaught)
            assertEquals(1, policy.generation.value)
        }
}
