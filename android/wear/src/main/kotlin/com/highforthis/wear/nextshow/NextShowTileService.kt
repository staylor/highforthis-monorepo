package com.highforthis.wear.nextshow

import androidx.wear.protolayout.ActionBuilders
import androidx.wear.protolayout.LayoutElementBuilders
import androidx.wear.protolayout.ResourceBuilders
import androidx.wear.protolayout.TimelineBuilders
import androidx.wear.protolayout.material3.ColorScheme
import androidx.wear.protolayout.material3.Typography
import androidx.wear.protolayout.material3.card
import androidx.wear.protolayout.material3.materialScope
import androidx.wear.protolayout.material3.primaryLayout
import androidx.wear.protolayout.material3.text
import androidx.wear.protolayout.material3.textEdgeButton
import androidx.wear.protolayout.modifiers.clickable
import androidx.wear.protolayout.types.LayoutColor
import androidx.wear.protolayout.types.layoutString
import androidx.wear.tiles.RequestBuilders
import androidx.wear.tiles.TileBuilders
import androidx.wear.tiles.TileService
import com.google.common.util.concurrent.ListenableFuture
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.VenueDay
import com.highforthis.core.model.WatchShowLink
import com.highforthis.wear.R
import com.highforthis.wear.WearMainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.guava.future
import java.time.Duration
import java.time.Instant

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
class NextShowTileService : TileService() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onTileRequest(requestParams: RequestBuilders.TileRequest): ListenableFuture<TileBuilders.Tile> =
        serviceScope.future {
            val outcome = NextShowRepository.load(applicationContext, recordFailure = true)
            val now = Instant.now()
            val refreshMillis =
                Duration
                    .between(now, outcome.nextRefreshAt)
                    .toMillis()
                    .coerceAtLeast(MIN_REFRESH_MILLIS)

            val show = outcome.show
            val layout =
                buildLayout(
                    requestParams = requestParams,
                    show = show,
                    unavailable = !outcome.loadedFromServer,
                )

            val nyMidnight = ApiDates.nextNewYorkMidnight(now)
            val expiresAtMidnight =
                show != null &&
                    !show.isCurrentOrUpcoming(VenueDay.todayInNewYork(nyMidnight))

            val timelineBuilder = TimelineBuilders.Timeline.Builder()
            if (expiresAtMidnight && nyMidnight.isAfter(now)) {
                val nowMillis = now.toEpochMilli()
                val midnightMillis = nyMidnight.toEpochMilli()
                timelineBuilder
                    .addTimelineEntry(
                        TimelineBuilders.TimelineEntry
                            .Builder()
                            .setValidity(
                                TimelineBuilders.TimeInterval
                                    .Builder()
                                    .setStartMillis(nowMillis)
                                    .setEndMillis(midnightMillis)
                                    .build(),
                            ).setLayout(
                                LayoutElementBuilders.Layout
                                    .Builder()
                                    .setRoot(layout)
                                    .build(),
                            ).build(),
                    ).addTimelineEntry(
                        TimelineBuilders.TimelineEntry
                            .Builder()
                            .setValidity(
                                TimelineBuilders.TimeInterval
                                    .Builder()
                                    .setStartMillis(midnightMillis)
                                    .setEndMillis(Long.MAX_VALUE)
                                    .build(),
                            ).setLayout(
                                LayoutElementBuilders.Layout
                                    .Builder()
                                    .setRoot(
                                        buildLayout(
                                            requestParams = requestParams,
                                            show = null,
                                            unavailable = true,
                                        ),
                                    ).build(),
                            ).build(),
                    )
            } else {
                timelineBuilder.addTimelineEntry(
                    TimelineBuilders.TimelineEntry
                        .Builder()
                        .setLayout(
                            LayoutElementBuilders.Layout
                                .Builder()
                                .setRoot(layout)
                                .build(),
                        ).build(),
                )
            }

            TileBuilders.Tile
                .Builder()
                .setResourcesVersion(RESOURCES_VERSION)
                .setFreshnessIntervalMillis(refreshMillis)
                .setTileTimeline(timelineBuilder.build())
                .build()
        }

    override fun onTileResourcesRequest(requestParams: RequestBuilders.ResourcesRequest): ListenableFuture<ResourceBuilders.Resources> =
        serviceScope.future {
            ResourceBuilders.Resources
                .Builder()
                .setVersion(RESOURCES_VERSION)
                .build()
        }

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun buildLayout(
        requestParams: RequestBuilders.TileRequest,
        show: NextShowSnapshot?,
        unavailable: Boolean,
    ): LayoutElementBuilders.LayoutElement {
        val showUri = WatchShowLink.buildUri(id = show?.id, title = show?.title)
        val showsUri = WatchShowLink.buildUri()
        val day = show?.venueDay

        return materialScope(
            context = this,
            deviceConfiguration = requestParams.deviceConfiguration,
            allowDynamicTheme = false,
            defaultColorScheme = TileColorScheme,
        ) {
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
                        onClick = clickable(action = launchDeepLinkAction(showUri), id = "open-next-show"),
                    ) {
                        if (show != null) {
                            LayoutElementBuilders.Column
                                .Builder()
                                .addContent(
                                    text(
                                        text = (day?.dayWithoutYear() ?: show.localDate).layoutString,
                                        typography = Typography.LABEL_SMALL,
                                        color = colorScheme.primary,
                                        maxLines = 1,
                                    ),
                                ).addContent(
                                    text(
                                        text = show.title.layoutString,
                                        typography = Typography.TITLE_SMALL,
                                        color = colorScheme.onSurface,
                                        maxLines = 2,
                                    ),
                                ).addContent(
                                    text(
                                        text = show.venue.layoutString,
                                        typography = Typography.BODY_SMALL,
                                        color = colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                    ),
                                ).build()
                        } else {
                            text(
                                text =
                                    getString(
                                        if (unavailable) R.string.open_shows else R.string.no_recommended_shows,
                                    ).layoutString,
                                typography = Typography.BODY_MEDIUM,
                                color = colorScheme.onSurface,
                                maxLines = 2,
                            )
                        }
                    }
                },
                bottomSlot = {
                    textEdgeButton(
                        onClick = clickable(action = launchDeepLinkAction(showsUri), id = "open-shows"),
                        labelContent = {
                            text(text = getString(R.string.shows).layoutString)
                        },
                    )
                },
            )
        }
    }

    private fun launchDeepLinkAction(uriString: String): ActionBuilders.LaunchAction =
        ActionBuilders.LaunchAction
            .Builder()
            .setAndroidActivity(
                ActionBuilders.AndroidActivity
                    .Builder()
                    .setPackageName(packageName)
                    .setClassName(WearMainActivity::class.java.name)
                    .addKeyToExtraMapping(
                        WearMainActivity.EXTRA_DEEP_LINK_URI,
                        ActionBuilders.stringExtra(uriString),
                    ).build(),
            ).build()

    companion object {
        private const val RESOURCES_VERSION = "1"
        private const val MIN_REFRESH_MILLIS = 60L * 1000L
    }
}
