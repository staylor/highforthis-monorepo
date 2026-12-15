package com.highforthis.wear.nextshow

import android.app.PendingIntent
import android.content.Intent
import android.graphics.drawable.Icon
import androidx.core.net.toUri
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.data.TimeRange
import androidx.wear.watchface.complications.datasource.ComplicationDataTimeline
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingTimelineComplicationDataSourceService
import androidx.wear.watchface.complications.datasource.TimeInterval
import androidx.wear.watchface.complications.datasource.TimelineEntry
import com.highforthis.core.R
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.VenueDay
import com.highforthis.core.model.WatchShowLink
import com.highforthis.wear.R as WearR
import com.highforthis.wear.WearMainActivity
import java.time.Instant

// Wear's validity range includes its end millisecond.
internal fun NextShowSnapshot?.complicationValidity(): TimeRange =
    this?.expiresAt?.let { TimeRange.before(it.minusMillis(1)) } ?: TimeRange.ALWAYS

/**
 * Wear OS watch face complication surfacing the next recommended show (SHORT_TEXT and LONG_TEXT).
 * Tapping opens [WearMainActivity] with `highforthis://shows?id=...&title=...` so Back returns
 * to the Upcoming Shows list.
 */
class NextShowComplicationService : SuspendingTimelineComplicationDataSourceService() {
    override fun getPreviewData(type: ComplicationType): ComplicationData? {
        val sample =
            NextShowSnapshot(
                id = "preview",
                title = getString(R.string.next_show),
                venue = getString(R.string.venue),
                localDate = VenueDay.todayInNewYork().iso,
            )
        return buildComplicationData(
            type = type,
            show = sample,
            unavailable = false,
            isPreview = true,
        )
    }

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationDataTimeline? {
        val outcome = NextShowRepository.load(applicationContext, recordFailure = true)
        val data =
            buildComplicationData(
                type = request.complicationType,
                show = outcome.show,
                unavailable = !outcome.loadedFromServer,
            ) ?: return null
        // The next update can be hours after the show's day ends, and a watch face may keep an expired show until then.
        val afterwards =
            outcome.show?.expiresAt?.let { expiresAt ->
                buildComplicationData(type = request.complicationType, show = null, unavailable = true)
                    ?.let { TimelineEntry(TimeInterval(expiresAt, Instant.ofEpochMilli(Long.MAX_VALUE)), it) }
            }
        return ComplicationDataTimeline(data, listOfNotNull(afterwards))
    }

    private fun buildComplicationData(
        type: ComplicationType,
        show: NextShowSnapshot?,
        unavailable: Boolean,
        isPreview: Boolean = false,
    ): ComplicationData? {
        val icon =
            MonochromaticImage
                .Builder(Icon.createWithResource(this, WearR.drawable.ic_complication_calendar))
                .build()
        val tapAction = if (isPreview) null else createTapAction(show)
        val day = show?.venueDay
        val validTimeRange = if (isPreview) TimeRange.ALWAYS else show.complicationValidity()

        return when (type) {
            ComplicationType.SHORT_TEXT -> {
                val primaryText = day?.shortDay() ?: getString(R.string.shows)
                val titleText = show?.title
                val contentDesc =
                    if (show != null && day != null) {
                        getString(R.string.date_and_show, day.spokenDay(), show.title)
                    } else {
                        getString(R.string.open_shows)
                    }
                ShortTextComplicationData
                    .Builder(
                        text = PlainComplicationText.Builder(primaryText).build(),
                        contentDescription = PlainComplicationText.Builder(contentDesc).build(),
                    ).apply {
                        if (!titleText.isNullOrBlank()) {
                            setTitle(PlainComplicationText.Builder(titleText).build())
                        }
                    }.setMonochromaticImage(icon)
                    .setValidTimeRange(validTimeRange)
                    .setTapAction(tapAction)
                    .build()
            }

            ComplicationType.LONG_TEXT -> {
                val primaryText =
                    show?.title ?: getString(
                        if (unavailable) R.string.open_shows else R.string.no_recommended_shows,
                    )
                val titleText =
                    if (show != null && day != null) {
                        getString(R.string.date_and_show, day.dayWithoutYear(), show.venue)
                    } else {
                        getString(R.string.app_name)
                    }
                val contentDesc =
                    if (show != null && day != null) {
                        getString(R.string.date_and_show, day.spokenDay(), show.title)
                    } else {
                        primaryText
                    }
                LongTextComplicationData
                    .Builder(
                        text = PlainComplicationText.Builder(primaryText).build(),
                        contentDescription = PlainComplicationText.Builder(contentDesc).build(),
                    ).setTitle(PlainComplicationText.Builder(titleText).build())
                    .setMonochromaticImage(icon)
                    .setValidTimeRange(validTimeRange)
                    .setTapAction(tapAction)
                    .build()
            }

            else -> {
                null
            }
        }
    }

    private fun createTapAction(show: NextShowSnapshot?): PendingIntent {
        val uriString = WatchShowLink.buildUri(id = show?.id, title = show?.title)
        val intent =
            Intent(Intent.ACTION_VIEW, uriString.toUri(), this, WearMainActivity::class.java).apply {
                putExtra(WearMainActivity.EXTRA_DEEP_LINK_URI, uriString)
            }
        return PendingIntent.getActivity(
            this,
            show?.id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}
