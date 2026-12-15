package com.highforthis.wear.nextshow

import android.content.Context
import com.highforthis.api.NextShowQuery
import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.NextShowMemory
import com.highforthis.core.model.NextShowRefreshOutcome
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.SharedPreferencesNextShowStorage
import com.highforthis.core.model.headline
import java.time.Instant
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull

internal val NextShowSnapshot.expiresAt: Instant?
    get() =
        venueDay
            ?.localDate
            ?.plusDays(1)
            ?.atStartOfDay(ApiDates.NEW_YORK_ZONE)
            ?.toInstant()

/** A tile has ten seconds to answer before the watch gives up on it, and a complication has about twenty. */
private val REQUEST_LIMIT = 8.seconds

/**
 * Fetches the next recommended show for both the Wear OS Complication and Tile, falling back
 * to [NextShowMemory] with exponential failure backoff and New York midnight expiration. A request
 * still waiting after [REQUEST_LIMIT] counts as failed, so that the saved show gets there in time.
 */
object NextShowRepository {
    suspend fun load(
        context: Context,
        recordFailure: Boolean = true,
    ): NextShowRefreshOutcome {
        val memory = NextShowMemory(SharedPreferencesNextShowStorage.from(context))
        return try {
            val data =
                withTimeoutOrNull(REQUEST_LIMIT) {
                    HighForThisClient.shared.data(NextShowQuery(), cachePolicy = CachePolicy.NETWORK_ONLY)
                } ?: error("No answer in time")
            val shows = data.shows ?: error("Missing shows payload")
            val node = shows.edges.firstOrNull()?.node
            val snapshot =
                node?.let {
                    NextShowSnapshot(
                        id = it.id,
                        title = it.headline,
                        venue = it.venue.name,
                        localDate = it.schedule.localDate,
                    )
                }
            memory.recordSuccess(snapshot)
        } catch (ce: CancellationException) {
            throw ce
        } catch (_: Throwable) {
            memory.recordFailure(incrementFailures = recordFailure)
        }
    }
}
