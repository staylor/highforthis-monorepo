package com.highforthis.core.model

import com.highforthis.api.PodcastQuery
import com.highforthis.core.config.AppConfiguration
import java.util.Locale
import kotlin.math.roundToLong

data class PlayableEpisode(
    val id: String,
    val title: String,
    val mediaUri: String,
)

object PodcastEpisode {
    /**
     * Formats duration in seconds rounded to hours and minutes (abbreviated in lists, wide in detail).
     */
    fun formatDuration(
        seconds: Double?,
        wide: Boolean = false,
        locale: Locale = Locale.getDefault(),
    ): String? {
        if (seconds == null || !seconds.isFinite() || seconds <= 0.0) return null
        val totalMinutes = ((seconds / 60.0).roundToLong()).coerceAtLeast(1L)
        return LocaleFormats.current.duration(totalMinutes / 60L, totalMinutes % 60L, wide, LocaleFormats.formatLocale(locale))
    }

    fun formatElapsed(seconds: Double): String {
        val safe = if (seconds.isFinite() && seconds > 0.0) seconds.toLong() else 0L
        val hours = safe / 3600L
        val minutes = (safe % 3600L) / 60L
        val secs = safe % 60L
        return if (hours > 0L) {
            "%d:%02d:%02d".format(Locale.US, hours, minutes, secs)
        } else {
            "%d:%02d".format(Locale.US, minutes, secs)
        }
    }

    /**
     * Collapses all runs of whitespace into single spaces for concise 2-line list previews.
     */
    fun preview(notes: String?): String? {
        if (notes.isNullOrBlank()) return null
        return notes.trim().split(Regex("""\s+""")).joinToString(" ")
    }

    fun playable(
        podcast: PodcastQuery.Podcast,
        uploadsRoot: String = AppConfiguration.uploadsUrl,
    ): PlayableEpisode? {
        val audio = podcast.audio ?: return null
        val url = AppConfiguration.uploadUrl(audio.destination, audio.fileName, uploadsRoot) ?: return null
        return PlayableEpisode(id = podcast.id, title = podcast.title, mediaUri = url)
    }
}
