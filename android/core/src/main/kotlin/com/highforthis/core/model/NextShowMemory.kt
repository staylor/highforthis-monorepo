package com.highforthis.core.model

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import java.time.Duration
import java.time.Instant
import kotlin.math.min
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

@Serializable
data class NextShowSnapshot(
    val id: String,
    val title: String,
    val venue: String,
    val localDate: String,
) {
    val venueDay: VenueDay?
        get() = VenueDay.parse(localDate)

    fun isCurrentOrUpcoming(todayInNewYork: VenueDay): Boolean {
        val parsed = venueDay ?: return false
        return parsed >= todayInNewYork
    }
}

@Serializable
data class NextShowRecord(
    val show: NextShowSnapshot? = null,
    val failures: Int = 0,
)

interface NextShowStorage {
    fun read(): String?

    fun write(raw: String)
}

class SharedPreferencesNextShowStorage(
    private val preferences: SharedPreferences,
    private val key: String = DEFAULT_KEY,
) : NextShowStorage {
    override fun read(): String? = preferences.getString(key, null)

    override fun write(raw: String) {
        preferences.edit { putString(key, raw) }
    }

    companion object {
        const val PREFS_NAME = "highforthis_next_show"
        const val DEFAULT_KEY = "next_show_record"

        fun from(context: Context): SharedPreferencesNextShowStorage =
            SharedPreferencesNextShowStorage(
                context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE),
            )
    }
}

data class NextShowRefreshOutcome(
    val show: NextShowSnapshot?,
    val loadedFromServer: Boolean,
    val nextRefreshAt: Instant,
)

/**
 * Persists the last known upcoming show for the Wear OS complication and tile, applies
 * exponential failure backoff (15/30/60 min), and clears stale shows at New York midnight.
 */
class NextShowMemory(
    private val storage: NextShowStorage,
    private val clockNow: () -> Instant = Instant::now,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun loadRecord(): NextShowRecord {
        val raw = storage.read() ?: return NextShowRecord()
        return try {
            json.decodeFromString<NextShowRecord>(raw)
        } catch (_: Throwable) {
            NextShowRecord()
        }
    }

    fun recordSuccess(show: NextShowSnapshot?): NextShowRefreshOutcome {
        val now = clockNow()
        val updated = NextShowRecord(show = show, failures = 0)
        saveRecord(updated)
        return NextShowRefreshOutcome(
            show = show,
            loadedFromServer = true,
            nextRefreshAt = nextNormalRefresh(now),
        )
    }

    fun recordFailure(incrementFailures: Boolean = true): NextShowRefreshOutcome {
        val now = clockNow()
        val current = loadRecord()
        val failures = if (incrementFailures) current.failures + 1 else current.failures
        val today = VenueDay.todayInNewYork(now)
        val fallback = current.show?.takeIf { it.isCurrentOrUpcoming(today) }
        val updated = NextShowRecord(show = fallback, failures = failures)
        if (updated != current) {
            saveRecord(updated)
        }
        return NextShowRefreshOutcome(
            show = fallback,
            loadedFromServer = false,
            nextRefreshAt = nextFailureRefresh(now, failures),
        )
    }

    fun currentFallback(): NextShowSnapshot? {
        val today = VenueDay.todayInNewYork(clockNow())
        return loadRecord().show?.takeIf { it.isCurrentOrUpcoming(today) }
    }

    private fun saveRecord(record: NextShowRecord) {
        storage.write(json.encodeToString(record))
    }

    companion object {
        private val NORMAL_REFRESH_INTERVAL: Duration = Duration.ofHours(3)
        private val FAILURE_BACKOFF_MINUTES = longArrayOf(15L, 30L, 60L)

        fun nextNormalRefresh(now: Instant): Instant {
            val threeHours = now.plus(NORMAL_REFRESH_INTERVAL)
            val nyMidnight = ApiDates.nextNewYorkMidnight(now)
            return if (threeHours.isBefore(nyMidnight)) threeHours else nyMidnight
        }

        fun nextFailureRefresh(
            now: Instant,
            failures: Int,
        ): Instant {
            val index = min(maxOf(failures - 1, 0), FAILURE_BACKOFF_MINUTES.lastIndex)
            val delay = Duration.ofMinutes(FAILURE_BACKOFF_MINUTES[index])
            val retryAt = now.plus(delay)
            val nyMidnight = ApiDates.nextNewYorkMidnight(now)
            return if (retryAt.isBefore(nyMidnight)) retryAt else nyMidnight
        }
    }
}
