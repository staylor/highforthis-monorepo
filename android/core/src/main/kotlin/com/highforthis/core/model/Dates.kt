package com.highforthis.core.model

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

object ApiDates {
    val NEW_YORK_ZONE: ZoneId = ZoneId.of("America/New_York")

    fun postedDate(
        epochMillis: Double?,
        locale: Locale = Locale.getDefault(),
    ): String? {
        val instant = toInstant(epochMillis) ?: return null
        val formatter = DateTimeFormatter.ofPattern("MMM d, yyyy", locale)
        return instant.atZone(NEW_YORK_ZONE).toLocalDate().format(formatter)
    }

    fun postedDay(
        epochMillis: Double?,
        locale: Locale = Locale.getDefault(),
    ): String? {
        val instant = toInstant(epochMillis) ?: return null
        val formatter = DateTimeFormatter.ofPattern("MMMM d, yyyy", locale)
        return instant.atZone(NEW_YORK_ZONE).toLocalDate().format(formatter)
    }

    fun nextNewYorkMidnight(now: Instant = Instant.now()): Instant =
        now
            .atZone(NEW_YORK_ZONE)
            .toLocalDate()
            .plusDays(1)
            .atStartOfDay(NEW_YORK_ZONE)
            .toInstant()

    private fun toInstant(epochMillis: Double?): Instant? {
        if (epochMillis == null || !epochMillis.isFinite()) return null
        return Instant.ofEpochMilli(epochMillis.toLong())
    }
}

/**
 * A civil calendar date at a venue (`YYYY-MM-DD`), formatted without timezone or DST shifts.
 */
data class VenueDay(
    val iso: String,
    val localDate: LocalDate,
) : Comparable<VenueDay> {
    val monthStart: VenueDay
        get() {
            val firstOfMonth = localDate.withDayOfMonth(1)
            return VenueDay(firstOfMonth.toString(), firstOfMonth)
        }

    val year: Int
        get() = localDate.year

    fun badgeDay(): String = String.format(Locale.US, "%02d", localDate.dayOfMonth)

    fun badgeWeekday(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("EEE", locale))

    fun spokenDay(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("EEEE, MMMM d", locale))

    fun fullDate(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("EEEE, MMMM d, yyyy", locale))

    fun monthHeading(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("MMMM yyyy", locale))

    fun shortMonth(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("MMM", locale))

    fun shortDay(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("MMM d", locale))

    fun dayWithoutYear(locale: Locale = Locale.getDefault()): String = localDate.format(DateTimeFormatter.ofPattern("EEE, MMM d", locale))

    override fun compareTo(other: VenueDay): Int = localDate.compareTo(other.localDate)

    companion object {
        private val ISO_DATE_PATTERN = Regex("""^\d{4}-\d{2}-\d{2}$""")

        fun parse(iso: String?): VenueDay? {
            if (iso == null || !ISO_DATE_PATTERN.matches(iso)) return null
            return try {
                val parsed = LocalDate.parse(iso)
                VenueDay(iso = iso, localDate = parsed)
            } catch (_: DateTimeParseException) {
                null
            }
        }

        fun todayInNewYork(now: Instant = Instant.now()): VenueDay {
            val localDate = now.atZone(ApiDates.NEW_YORK_ZONE).toLocalDate()
            return VenueDay(iso = localDate.toString(), localDate = localDate)
        }
    }
}

object DateFormats {
    private val TIME_PREFIX_PATTERN = Regex("""^\d{2}:\d{2}""")

    /**
     * Formats a venue's advertised civil date and optional `HH:mm` local time without applying
     * device timezone or DST transitions (e.g., `2026-03-08` at `02:30` formats faithfully).
     */
    fun venueScheduleLabel(
        localDate: String,
        localTime: String?,
        locale: Locale = Locale.getDefault(),
    ): String {
        val day = VenueDay.parse(localDate) ?: return localDate
        val dateText = day.fullDate(locale)
        val parsedTime = parseLocalTime(localTime) ?: return dateText
        val timeText = parsedTime.format(DateTimeFormatter.ofPattern("h:mm a", locale))
        return "$dateText at $timeText"
    }

    internal fun parseLocalTime(raw: String?): LocalTime? {
        val prefix = raw?.trim()?.take(5) ?: return null
        if (!TIME_PREFIX_PATTERN.matches(prefix)) return null
        return try {
            LocalTime.parse(prefix)
        } catch (_: DateTimeParseException) {
            null
        }
    }
}
