package com.highforthis.wear.nextshow

import android.content.ComponentName
import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders.LayoutElement
import androidx.wear.protolayout.layout.column
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.MaterialScope
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.card
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.LayoutModifier
import androidx.wear.protolayout.modifiers.clickable
import androidx.wear.protolayout.modifiers.clip
import androidx.wear.protolayout.types.LayoutColor
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.Material3TileService
import androidx.wear.tiles.RequestBuilders.TileRequest
import androidx.wear.tiles.TileBuilders.Tile
import androidx.wear.tiles.tile
import androidx.wear.tiles.timeInterval
import androidx.wear.tiles.timeline
import androidx.wear.tiles.timelineEntry
import com.highforthis.core.R
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.WatchShowLink
import com.highforthis.wear.WearMainActivity
import java.time.Duration
import java.time.Instant
import kotlin.time.Duration as KotlinDuration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private val TileColorScheme =
    ColorScheme(
        primary = LayoutColor(0xFFFF70B7.toInt()),
        primaryDim = LayoutColor(0xFFE50082.toInt()),
        primaryContainer = LayoutColor(0xFF4A1230.toInt()),
        onPrimary = LayoutColor(0xFF000000.toInt()),
        onPrimaryContainer = LayoutColor(0xFFFFD8E8.toInt()),
        secondary = LayoutColor(0xFFD6B9C7.toInt()),
        onSecondary = LayoutColor(0xFF000000.toInt()),
        secondaryContainer = LayoutColor(0xFF26262C.toInt()),
        onSecondaryContainer = LayoutColor(0xFFF5F5F7.toInt()),
        surfaceContainerLow = LayoutColor(0xFF141418.toInt()),
        surfaceContainer = LayoutColor(0xFF1A1A1E.toInt()),
        surfaceContainerHigh = LayoutColor(0xFF26262C.toInt()),
        onSurface = LayoutColor(0xFFF5F5F7.toInt()),
        onSurfaceVariant = LayoutColor(0xFFA1A1AA.toInt()),
        outline = LayoutColor(0xFF3A3A42.toInt()),
        outlineVariant = LayoutColor(0xFF28282E.toInt()),
        background = LayoutColor(0xFF000000.toInt()),
        onBackground = LayoutColor(0xFFF5F5F7.toInt()),
    )

/**
 * Wear OS Tile displaying the next recommended show with deep-link navigation to Show Detail
 * stacked above Upcoming Shows.
 */
class NextShowTileService :
    Material3TileService(
        allowDynamicTheme = false,
        defaultColorScheme = TileColorScheme,
    ) {
    override suspend fun MaterialScope.tileResponse(requestParams: TileRequest): Tile {
        val outcome = withContext(Dispatchers.IO) { NextShowRepository.load(applicationContext) }
        val now = Instant.now()
        val expiresAt = outcome.show?.expiresAt?.takeIf { it.isAfter(now) }
        val show = outcome.show.takeIf { expiresAt != null }
        val layout = nextShowLayout(show, unavailable = !outcome.loadedFromServer)
        val entries =
            if (expiresAt == null) {
                arrayOf(timelineEntry(layout))
            } else {
                val midnight = expiresAt.toEpochMilli().milliseconds
                arrayOf(
                    timelineEntry(layout, timeInterval(now.toEpochMilli().milliseconds, midnight)),
                    timelineEntry(nextShowLayout(show = null, unavailable = true), timeInterval(midnight, KotlinDuration.INFINITE)),
                )
            }
        return tile(
            timeline = timeline(*entries),
            freshness =
                Duration
                    .between(now, outcome.nextRefreshAt)
                    .toMillis()
                    .milliseconds
                    .coerceAtLeast(1.minutes),
        )
    }

    private fun MaterialScope.nextShowLayout(
        show: NextShowSnapshot?,
        unavailable: Boolean,
    ): LayoutElement =
        primaryLayout(
            titleSlot = {
                text(
                    text = getString(R.string.next_show).layoutString,
                    typography = Typography.LABEL_SMALL,
                    color = colorScheme.primary,
                )
            },
            mainSlot = {
                card(
                    onClick = open("open-next-show", WatchShowLink.buildUri(id = show?.id, title = show?.title)),
                    // The card is as small as its words, and its round corners would cut off the last line's ends.
                    modifier = LayoutModifier.clip(shapes.none),
                ) {
                    if (show != null) {
                        column(
                            text(
                                text = (show.venueDay?.dayWithoutYear() ?: show.localDate).layoutString,
                                typography = Typography.LABEL_SMALL,
                                color = colorScheme.primary,
                                maxLines = 1,
                            ),
                            text(
                                text = show.title.layoutString,
                                typography = Typography.TITLE_SMALL,
                                color = colorScheme.onSurface,
                                maxLines = 2,
                            ),
                            text(
                                text = show.venue.layoutString,
                                typography = Typography.BODY_SMALL,
                                color = colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            ),
                        )
                    } else {
                        text(
                            text = getString(if (unavailable) R.string.open_shows else R.string.no_recommended_shows).layoutString,
                            typography = Typography.BODY_MEDIUM,
                            color = colorScheme.onSurface,
                            maxLines = 2,
                        )
                    }
                }
            },
            bottomSlot = {
                textEdgeButton(
                    onClick = open("open-shows", WatchShowLink.buildUri()),
                    labelContent = { text(text = getString(R.string.shows).layoutString) },
                )
            },
        )

    private fun open(
        id: String,
        uri: String,
    ) = clickable(
        action =
            ActionBuilders.launchAction(
                ComponentName(this, WearMainActivity::class.java),
                mapOf(WearMainActivity.EXTRA_DEEP_LINK_URI to ActionBuilders.stringExtra(uri)),
            ),
        id = id,
    )
}
