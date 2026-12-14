package com.highforthis.core.model

import android.icu.text.MeasureFormat
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import android.text.format.DateFormat
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.temporal.TemporalAccessor
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * How a locale writes dates and lengths of time. Android knows for every locale. Unit tests run
 * without Android, so they set [current] to a stand-in.
 */
interface LocaleFormats {
    /** The locale's pattern for the fields a skeleton names: "yMMMd" is "MMM d, y" in English. */
    fun datePattern(
        skeleton: String,
        locale: Locale,
    ): String

    /** "1 hour, 2 minutes" when wide and "1 hr, 2 min" when not, without a part that is zero. */
    fun duration(
        hours: Long,
        minutes: Long,
        wide: Boolean,
        locale: Locale,
    ): String

    companion object {
        private val FORMATS = mapOf("en" to "en-US", "es" to "es-MX", "fr" to "fr-FR")

        @Volatile
        var current: LocaleFormats = AndroidLocaleFormats

        /**
         * Gives a regionless catalog language (`es`) its format locale (`es-MX`, for day-first
         * dates, the 12-hour clock and comma thousands), while leaving a locale that already has a
         * region (`en-GB`, `fr-CA`) alone.
         */
        fun formatLocale(locale: Locale): Locale {
            if (locale.country.isNotEmpty()) return locale
            val tag = FORMATS[locale.language] ?: return locale
            return Locale.forLanguageTag(tag)
        }

        /** Formats whole numbers in [locale]'s regional conventions. */
        fun integerFormat(locale: Locale): NumberFormat = NumberFormat.getIntegerInstance(formatLocale(locale))
    }
}

private object AndroidLocaleFormats : LocaleFormats {
    override fun datePattern(
        skeleton: String,
        locale: Locale,
    ): String = DateFormat.getBestDateTimePattern(locale, skeleton)

    override fun duration(
        hours: Long,
        minutes: Long,
        wide: Boolean,
        locale: Locale,
    ): String {
        val parts =
            buildList {
                if (hours > 0L) add(Measure(hours, MeasureUnit.HOUR))
                if (minutes > 0L || hours == 0L) add(Measure(minutes, MeasureUnit.MINUTE))
            }
        val width = if (wide) MeasureFormat.FormatWidth.WIDE else MeasureFormat.FormatWidth.SHORT
        return MeasureFormat.getInstance(locale, width).formatMeasures(*parts.toTypedArray())
    }
}

/**
 * Dates and times in a locale's own order and wording. A skeleton names the fields to show and
 * the locale's pattern arranges them: "yMMMd" is "Dec 3, 2025" in English and "3 dic 2025" in
 * Spanish.
 */
object LocalizedDates {
    private val formatters = ConcurrentHashMap<Pair<String, Locale>, DateTimeFormatter>()

    /**
     * Formats the fields a skeleton names. Each result stands on its own as a label or a heading,
     * so it starts with a capital in the languages that write days and months in lower case.
     */
    fun format(
        value: TemporalAccessor,
        skeleton: String,
        locale: Locale,
    ): String {
        val resolved = LocaleFormats.formatLocale(locale)
        val formatter =
            formatters.getOrPut(skeleton to resolved) {
                DateTimeFormatter.ofPattern(LocaleFormats.current.datePattern(skeleton, resolved), resolved)
            }
        return formatter.format(value).replaceFirstChar { it.titlecase(resolved) }
    }
}

object ApiDates {
    val NEW_YORK_ZONE: ZoneId = ZoneId.of("America/New_York")

    fun postedDate(
        epochMillis: Double?,
        locale: Locale = Locale.getDefault(),
    ): String? {
        val instant = toInstant(epochMillis) ?: return null
        return LocalizedDates.format(instant.atZone(NEW_YORK_ZONE).toLocalDate(), "yMMMd", locale)
    }

    fun postedDay(
        epochMillis: Double?,
        locale: Locale = Locale.getDefault(),
    ): String? {
        val instant = toInstant(epochMillis) ?: return null
        return LocalizedDates.format(instant.atZone(NEW_YORK_ZONE).toLocalDate(), "yMMMMd", locale)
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

    /** Wed */
    fun badgeWeekday(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "E", locale)

    /** Wednesday, December 3 */
    fun spokenDay(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "MMMMEEEEd", locale)

    /** Wednesday, December 3, 2025 */
    fun fullDate(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "yMMMMEEEEd", locale)

    /** December 2025 */
    fun monthHeading(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "yMMMM", locale)

    /** Dec */
    fun shortMonth(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "MMM", locale)

    /** Dec 3 */
    fun shortDay(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "MMMd", locale)

    /** Wed, Dec 3 */
    fun dayWithoutYear(locale: Locale = Locale.getDefault()): String = LocalizedDates.format(localDate, "MMMEd", locale)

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
        val time = parseLocalTime(localTime) ?: return day.fullDate(locale)
        // The locale's pattern joins the day and the time, in the 12 or 24 hours it counts in
        return LocalizedDates.format(day.localDate.atTime(time), "yMMMMEEEEdjmm", locale)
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
