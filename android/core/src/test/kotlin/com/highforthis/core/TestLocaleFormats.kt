package com.highforthis.core

import com.highforthis.core.model.LocaleFormats
import java.util.Locale

/**
 * Stands in for Android, which unit tests run without: the patterns it gives for the skeletons
 * the app formats with, in the languages the tests format in, and how it writes a length of time
 * in English.
 */
object TestLocaleFormats : LocaleFormats {
    val SPANISH: Locale = Locale.forLanguageTag("es-MX")
    val FRENCH: Locale = Locale.forLanguageTag("fr-FR")
    val PORTUGUESE: Locale = Locale.forLanguageTag("pt-BR")

    private val patterns =
        mapOf(
            Locale.US to
                mapOf(
                    "E" to "ccc",
                    "MMM" to "LLL",
                    "MMMd" to "MMM d",
                    "MMMEd" to "EEE, MMM d",
                    "MMMMEEEEd" to "EEEE, MMMM d",
                    "yMMMd" to "MMM d, y",
                    "yMMMMd" to "MMMM d, y",
                    "yMMMM" to "MMMM y",
                    "yMMMMEEEEd" to "EEEE, MMMM d, y",
                    "yMMMMEEEEdjmm" to "EEEE, MMMM d, y 'at' h:mm a",
                ),
            SPANISH to
                mapOf(
                    "E" to "ccc",
                    "MMMEd" to "EEE, d 'de' MMM",
                    "yMMMd" to "d MMM y",
                    "yMMMM" to "MMMM 'de' y",
                    "yMMMMEEEEd" to "EEEE, d 'de' MMMM 'de' y",
                    "yMMMMEEEEdjmm" to "EEEE, d 'de' MMMM 'de' y, h:mm a",
                ),
            FRENCH to
                mapOf(
                    "yMMMd" to "d MMM y",
                    "yMMMM" to "MMMM y",
                    "yMMMMEEEEd" to "EEEE d MMMM y",
                    "yMMMMEEEEdjmm" to "EEEE d MMMM y 'à' HH:mm",
                ),
            PORTUGUESE to
                mapOf(
                    "yMMMM" to "MMMM 'de' y",
                    "yMMMMEEEEd" to "EEEE, d 'de' MMMM 'de' y",
                    "yMMMMEEEEdjmm" to "EEEE, d 'de' MMMM 'de' y 'às' HH:mm",
                ),
        )

    fun install() {
        LocaleFormats.current = this
    }

    override fun datePattern(
        skeleton: String,
        locale: Locale,
    ): String = patterns.getValue(locale).getValue(skeleton)

    override fun duration(
        hours: Long,
        minutes: Long,
        wide: Boolean,
        locale: Locale,
    ): String {
        val parts =
            listOfNotNull(
                (if (wide) plural(hours, "hour") else "$hours hr").takeIf { hours > 0L },
                (if (wide) plural(minutes, "minute") else "$minutes min").takeIf { minutes > 0L || hours == 0L },
            )
        return parts.joinToString()
    }

    private fun plural(
        count: Long,
        unit: String,
    ): String = if (count == 1L) "$count $unit" else "$count ${unit}s"
}
