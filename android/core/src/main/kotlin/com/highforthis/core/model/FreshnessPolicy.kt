package com.highforthis.core.model

import android.os.SystemClock
import java.time.Instant
import kotlin.time.Duration
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Invalidates the GraphQL cache and bumps [generation] when the app returns after being away
 * for at least [staleAfter] (15 minutes, including device sleep via `CLOCK_BOOTTIME`) or across
 * a New York calendar midnight.
 */
class FreshnessPolicy(
    private val staleAfter: Duration = DEFAULT_STALE_AFTER,
    private val monotonicNanos: () -> Long = ::defaultElapsedRealtimeNanos,
    private val clockNow: () -> Instant = Instant::now,
    private val clearCache: suspend () -> Unit,
    private val onClearCacheError: (Throwable) -> Unit = {},
) {
    private val lock = Any()
    private var awaySinceNanos: Long? = null
    private var awayDay: VenueDay? = null

    private val _generation = MutableStateFlow(0)
    val generation: StateFlow<Int> = _generation.asStateFlow()

    fun markAway() {
        synchronized(lock) {
            if (awaySinceNanos == null) {
                awaySinceNanos = monotonicNanos()
                awayDay = VenueDay.todayInNewYork(clockNow())
            }
        }
    }

    suspend fun markActive() {
        val leftAt: Long
        val leftDay: VenueDay?
        val isStale: Boolean
        synchronized(lock) {
            leftAt = awaySinceNanos ?: return
            leftDay = awayDay
            awaySinceNanos = null
            awayDay = null

            val elapsedNanos = (monotonicNanos() - leftAt).coerceAtLeast(0L)
            val today = VenueDay.todayInNewYork(clockNow())
            isStale = elapsedNanos >= staleAfter.inWholeNanoseconds || (leftDay != null && leftDay != today)
        }
        if (!isStale) return

        try {
            refresh()
        } catch (ce: CancellationException) {
            synchronized(lock) {
                if (awaySinceNanos == null) {
                    awaySinceNanos = leftAt
                    awayDay = leftDay
                }
            }
            throw ce
        }
    }

    /** Forgets what was cached and has every open screen load again, however recent it is. */
    suspend fun refresh() {
        try {
            clearCache()
        } catch (ce: CancellationException) {
            throw ce
        } catch (t: Throwable) {
            onClearCacheError(t)
        }
        synchronized(lock) {
            _generation.value += 1
        }
    }

    companion object {
        val DEFAULT_STALE_AFTER: Duration = 15.minutes

        internal fun defaultElapsedRealtimeNanos(): Long =
            try {
                SystemClock.elapsedRealtimeNanos()
            } catch (_: Throwable) {
                System.nanoTime()
            }
    }
}
