package com.highforthis.wear.ui

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Mic
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnItemScope
import androidx.wear.compose.foundation.lazy.TransformingLazyColumnScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.itemsIndexed
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.SurfaceTransformation
import androidx.wear.compose.material3.SwipeToDismissBox
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TextDefaults
import androidx.wear.compose.material3.lazy.rememberTransformationSpec
import androidx.wear.compose.material3.lazy.transformedHeight
import com.highforthis.api.ArtistQuery
import com.highforthis.api.ShowQuery
import com.highforthis.api.VenueQuery
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFeed
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.DateFormats
import com.highforthis.core.model.Directions
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.ShowMonth
import com.highforthis.core.model.headline
import com.highforthis.core.model.rowWords
import com.highforthis.core.model.venueDay
import kotlinx.coroutines.launch

@Composable
fun WearShowsScreen(
    client: HighForThisClient,
    initialFilter: ShowFilter,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
    headerName: String? = null,
) {
    var selectedYear by rememberSaveable(initialFilter) { mutableStateOf(initialFilter.year) }
    var pickingYear by rememberSaveable(initialFilter) { mutableStateOf(false) }
    val activeFilter = remember(initialFilter, selectedYear) { initialFilter.copy(year = selectedYear) }
    val feed =
        rememberWearRouteState("shows-feed", initialFilter.kind, initialFilter.artist, initialFilter.venue) {
            Feeds.shows(client)
        }
    val snapshot by feed.state.collectAsStateWithLifecycle()

    val availableYears =
        remember(snapshot.years, selectedYear) {
            val year = selectedYear
            if (year != null && year !in snapshot.years) {
                (snapshot.years + year).sortedDescending()
            } else {
                snapshot.years
            }
        }

    LaunchedEffect(activeFilter, freshnessGeneration) {
        feed.load(activeFilter, generation = freshnessGeneration)
    }

    // The years cover the list without being a screen of their own, so the swipe that closes them is caught here.
    // It would otherwise reach the box around every screen, which leaves the list too.
    BackHandler(enabled = pickingYear) { pickingYear = false }
    SwipeToDismissBox(
        onDismissed = { pickingYear = false },
        modifier = modifier,
        backgroundKey = if (pickingYear) "shows" else "nothing",
        contentKey = if (pickingYear) "years" else "shows",
        userSwipeEnabled = pickingYear,
    ) { isBackground ->
        if (pickingYear && !isBackground) {
            WearYearPickerScreen(
                years = availableYears,
                isByYear = activeFilter.isByYear,
                onSelectYear = { year ->
                    selectedYear = year
                    pickingYear = false
                },
            )
        } else {
            WearShowsList(
                feed = feed,
                filter = activeFilter,
                years = availableYears,
                headerName = headerName,
                onPickYear = { pickingYear = true },
                onNavigate = onNavigate,
                modifier = if (isBackground) Modifier.clearAndSetSemantics {} else Modifier,
            )
        }
    }
}

@Composable
private fun WearShowsList(
    feed: ShowFeed,
    filter: ShowFilter,
    years: List<Int>,
    headerName: String?,
    onPickYear: () -> Unit,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val locale = LocalLocale.current.platformLocale
    val months = remember(snapshot.items, locale) { ShowMonth.group(snapshot.items, locale) }
    val showYearFilter = filter.kind == ShowKind.HISTORY && years.isNotEmpty()
    val kindTitle =
        stringResource(
            if (filter.kind == ShowKind.UPCOMING) {
                if (headerName != null) R.string.recommended_shows else R.string.shows
            } else {
                R.string.show_history_title
            },
        )
    val screenTitle = headerName ?: kindTitle

    when {
        !snapshot.hasLoaded && snapshot.error == null && !showYearFilter -> {
            WearLoadingView(modifier = modifier)
        }

        !snapshot.hasLoaded && snapshot.error != null && !showYearFilter -> {
            WearLoadFailedView(
                error = snapshot.error!!,
                onRetry = { scope.launch { feed.retry() } },
                modifier = modifier,
            )
        }

        else -> {
            WearScreenList(modifier = modifier) {
                item(key = "title") {
                    WearScreenTitle(title = screenTitle)
                }

                if (headerName != null) {
                    item(key = "subtitle") {
                        Text(
                            text = kindTitle,
                            fontSize = 11.sp,
                            color = WearColors.OnSurfaceVariant,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                if (showYearFilter) {
                    item(key = "year-filter") {
                        val currentLabel =
                            when {
                                filter.year != null -> filter.year.toString()
                                filter.isByYear -> years.first().toString()
                                else -> stringResource(R.string.all_years)
                            }
                        WearListButton(
                            onClick = onPickYear,
                            icon = Icons.Default.CalendarMonth,
                            title = "${stringResource(R.string.filter_by_year)}: $currentLabel",
                            modifier = Modifier.testTag("year-filter"),
                        )
                    }
                }

                if (snapshot.hasLoaded && snapshot.error != null && !snapshot.hasNextPage) {
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                }

                if (!snapshot.hasLoaded && snapshot.error == null) {
                    item(key = "loading") {
                        WearEmptyMessage(message = stringResource(R.string.loading))
                    }
                } else if (!snapshot.hasLoaded && snapshot.error != null) {
                    item(key = "error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                } else if (months.isEmpty()) {
                    item(key = "empty") {
                        WearEmptyMessage(
                            icon = Icons.Default.Mic,
                            message =
                                stringResource(
                                    if (filter.kind == ShowKind.UPCOMING) {
                                        R.string.no_recommended_shows
                                    } else {
                                        R.string.no_shows
                                    },
                                ),
                        )
                    }
                } else {
                    wearShowMonthSections(
                        months = months,
                        filter = filter,
                        onShowClick = { show ->
                            onNavigate(WearRoute.ShowDetail(id = show.id, title = show.headline))
                        },
                    )
                }

                if (snapshot.hasLoaded && snapshot.error != null && snapshot.hasNextPage) {
                    item(key = "load-more-error") {
                        WearRetryCard(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                        )
                    }
                }

                if (snapshot.hasNextPage) {
                    item(key = "load-more") {
                        WearLoadMoreButton(
                            isLoading = snapshot.isLoadingMore,
                            enabled = !snapshot.isLoading && snapshot.error == null,
                            onLoadMore = { scope.launch { feed.loadMore() } },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun WearYearPickerScreen(
    years: List<Int>,
    isByYear: Boolean,
    onSelectYear: (Int?) -> Unit,
    modifier: Modifier = Modifier,
) {
    WearScreenList(modifier = modifier) {
        item(key = "year-picker-title") {
            WearScreenTitle(title = stringResource(R.string.filter_by_year))
        }
        if (!isByYear) {
            item(key = "year-all") {
                WearListButton(
                    onClick = { onSelectYear(null) },
                    title = stringResource(R.string.all_years),
                    modifier = Modifier.testTag("year-option-all"),
                )
            }
        }
        itemsIndexed(items = years, key = { _, year -> "year-$year" }) { index, year ->
            WearListButton(
                onClick = { onSelectYear(if (isByYear && index == 0) null else year) },
                title = year.toString(),
                modifier = Modifier.testTag("year-option-$year"),
            )
        }
    }
}

private fun TransformingLazyColumnScope.wearShowMonthSections(
    months: List<ShowMonth>,
    filter: ShowFilter,
    onShowClick: (ShowList_show) -> Unit,
    keyPrefix: String = "wear-shows",
) {
    for (month in months) {
        item(key = "$keyPrefix-month-${month.id}") {
            val locale = LocalLocale.current.platformLocale
            WearSectionLabel(title = month.heading(locale))
        }
        items(items = month.shows, key = { "$keyPrefix-${it.id}" }) { show ->
            WearShowRow(
                show = show,
                filter = filter,
                onClick = { onShowClick(show) },
            )
        }
    }
}

@Composable
private fun TransformingLazyColumnItemScope.WearShowRow(
    show: ShowList_show,
    filter: ShowFilter,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    val words = remember(show, filter) { show.rowWords(filter) }
    val eyebrow = remember(show.schedule.localDate, locale) { show.venueDay?.dayWithoutYear(locale) }
    WearRowCard(
        eyebrow = eyebrow,
        title = words.title,
        detail = words.detail,
        onClick = onClick,
        modifier = modifier.testTag("show-${show.id}"),
    )
}

@Composable
fun WearShowDetailScreen(
    client: HighForThisClient,
    showId: String,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        rememberWearRouteState("show-detail", showId) {
            QueryState<String, ShowQuery.Data> { id, policy ->
                client.data(ShowQuery(id = id), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()

    LaunchedEffect(showId, freshnessGeneration) {
        queryState.load(showId, generation = freshnessGeneration)
    }

    val show = snapshot.data?.show
    when {
        snapshot.data == null && snapshot.visibleError == null -> {
            WearLoadingView(modifier = modifier)
        }

        snapshot.data == null && snapshot.visibleError != null -> {
            WearLoadFailedView(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(showId, refresh = true) } },
                modifier = modifier,
            )
        }

        snapshot.data != null && show == null -> {
            WearNotFoundView(modifier = modifier)
        }

        show != null -> {
            val locale = LocalLocale.current.platformLocale
            val scheduleLabel =
                remember(show.schedule.localDate, show.schedule.localTime, locale) {
                    DateFormats.venueScheduleLabel(show.schedule.localDate, show.schedule.localTime, locale)
                }

            WearScreenList(modifier = modifier) {
                item(key = "header") {
                    Column(
                        modifier =
                            Modifier
                                .fillMaxWidth()
                                .testTag("detail-header")
                                .minimumVerticalContentPadding(
                                    TextDefaults.minimumTopListContentPadding,
                                    TextDefaults.minimumBottomListContentPadding,
                                ).padding(horizontal = 4.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = scheduleLabel,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = WearColors.Accent,
                            textAlign = TextAlign.Center,
                            // The top of a round screen is narrow, and a date is long in some languages
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
                        )
                        Text(
                            text = show.headline,
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            color = WearColors.OnSurface,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                snapshot.visibleError?.let { refreshError ->
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = refreshError,
                            onRetry = { scope.launch { queryState.load(showId, refresh = true) } },
                        )
                    }
                }

                item(key = "venue-section") {
                    WearSectionLabel(title = stringResource(R.string.venue))
                }
                item(key = "venue-row") {
                    WearRowCard(
                        title = show.venue.name,
                        onClick = { onNavigate(WearRoute.VenueDetail(show.venue.slug, show.venue.name)) },
                        modifier = Modifier.testTag("venue-${show.venue.slug}"),
                    )
                }

                if (show.artists.isNotEmpty()) {
                    item(key = "artists-section") {
                        WearSectionLabel(title = stringResource(R.string.artists))
                    }
                    items(items = show.artists, key = { "artist-${it.id}" }) { artist ->
                        WearListButton(
                            onClick = { onNavigate(WearRoute.ArtistDetail(artist.slug, artist.name)) },
                            title = artist.name,
                            modifier = Modifier.testTag("artist-${artist.slug}"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun WearArtistDetailScreen(
    client: HighForThisClient,
    slug: String,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        rememberWearRouteState("artist-detail", slug) {
            QueryState<String, ArtistQuery.Data> { artistSlug, policy ->
                client.data(ArtistQuery(slug = artistSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val data = snapshot.data
    val artist = data?.artist
    when {
        data == null && snapshot.visibleError == null -> {
            WearLoadingView(modifier = modifier)
        }

        data == null && snapshot.visibleError != null -> {
            WearLoadFailedView(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                modifier = modifier,
            )
        }

        data != null && artist == null -> {
            WearNotFoundView(modifier = modifier)
        }

        artist != null -> {
            val locale = LocalLocale.current.platformLocale
            val upcoming =
                remember(data.shows) {
                    data.shows
                        ?.datedShowsSection_shows
                        ?.edges
                        ?.map { it.node.showList_show }
                        .orEmpty()
                }
            val upcomingMonths = remember(upcoming, locale) { ShowMonth.group(upcoming, locale) }
            val upcomingHasNext =
                data.shows
                    ?.datedShowsSection_shows
                    ?.pageInfo
                    ?.hasNextPage == true
            val attended =
                remember(data.attended) {
                    data.attended
                        ?.datedShowsSection_shows
                        ?.edges
                        ?.map { it.node.showList_show }
                        .orEmpty()
                }
            val attendedMonths = remember(attended, locale) { ShowMonth.group(attended, locale) }
            val attendedHasNext =
                data.attended
                    ?.datedShowsSection_shows
                    ?.pageInfo
                    ?.hasNextPage == true
            val attendedCount = data.attended?.count ?: attended.size

            val upcomingFilter = ShowFilter(kind = ShowKind.UPCOMING, artist = slug)
            val historyFilter = ShowFilter(kind = ShowKind.HISTORY, artist = slug)

            WearScreenList(modifier = modifier) {
                item(key = "header") {
                    WearScreenTitle(title = artist.name)
                }

                snapshot.visibleError?.let { refreshError ->
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = refreshError,
                            onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        )
                    }
                }

                if (upcomingMonths.isNotEmpty()) {
                    item(key = "upcoming-heading") {
                        WearSectionLabel(title = stringResource(R.string.recommended_shows))
                    }
                    wearShowMonthSections(
                        months = upcomingMonths,
                        filter = upcomingFilter,
                        onShowClick = { show -> onNavigate(WearRoute.ShowDetail(show.id, show.headline)) },
                        keyPrefix = "upcoming",
                    )
                    if (upcomingHasNext) {
                        item(key = "view-all-upcoming") {
                            WearListButton(
                                onClick = { onNavigate(WearRoute.Shows(upcomingFilter, headerName = artist.name)) },
                                title = stringResource(R.string.view_all),
                                modifier = Modifier.testTag("view-all-upcoming"),
                            )
                        }
                    }
                }

                if (attendedMonths.isNotEmpty()) {
                    item(key = "attended-heading") {
                        WearSectionLabel(
                            title =
                                "${stringResource(R.string.attended)} · ${
                                    pluralStringResource(R.plurals.show_count, attendedCount, attendedCount)
                                }",
                        )
                    }
                    wearShowMonthSections(
                        months = attendedMonths,
                        filter = historyFilter,
                        onShowClick = { show -> onNavigate(WearRoute.ShowDetail(show.id, show.headline)) },
                        keyPrefix = "attended",
                    )
                    if (attendedHasNext) {
                        item(key = "view-all-history") {
                            WearListButton(
                                onClick = { onNavigate(WearRoute.Shows(historyFilter, headerName = artist.name)) },
                                title = stringResource(R.string.view_all),
                                modifier = Modifier.testTag("view-all-history"),
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun WearVenueDetailScreen(
    client: HighForThisClient,
    slug: String,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        rememberWearRouteState("venue-detail", slug) {
            QueryState<String, VenueQuery.Data> { venueSlug, policy ->
                client.data(VenueQuery(slug = venueSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val data = snapshot.data
    val venue = data?.venue
    when {
        data == null && snapshot.visibleError == null -> {
            WearLoadingView(modifier = modifier)
        }

        data == null && snapshot.visibleError != null -> {
            WearLoadFailedView(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                modifier = modifier,
            )
        }

        data != null && venue == null -> {
            WearNotFoundView(modifier = modifier)
        }

        venue != null -> {
            val locale = LocalLocale.current.platformLocale
            val upcoming =
                remember(data.shows) {
                    data.shows
                        ?.datedShowsSection_shows
                        ?.edges
                        ?.map { it.node.showList_show }
                        .orEmpty()
                }
            val upcomingMonths = remember(upcoming, locale) { ShowMonth.group(upcoming, locale) }
            val upcomingHasNext =
                data.shows
                    ?.datedShowsSection_shows
                    ?.pageInfo
                    ?.hasNextPage == true
            val attended =
                remember(data.attended) {
                    data.attended
                        ?.datedShowsSection_shows
                        ?.edges
                        ?.map { it.node.showList_show }
                        .orEmpty()
                }
            val attendedMonths = remember(attended, locale) { ShowMonth.group(attended, locale) }
            val attendedHasNext =
                data.attended
                    ?.datedShowsSection_shows
                    ?.pageInfo
                    ?.hasNextPage == true
            val attendedCount = data.attended?.count ?: attended.size

            val upcomingFilter = ShowFilter(kind = ShowKind.UPCOMING, venue = slug)
            val historyFilter = ShowFilter(kind = ShowKind.HISTORY, venue = slug)
            val geoUri =
                remember(venue) {
                    Directions.geoUri(
                        venueName = venue.name,
                        address = venue.address,
                        latitude = venue.coordinates?.latitude,
                        longitude = venue.coordinates?.longitude,
                    )
                }
            val addressLines =
                listOfNotNull(
                    venue.address?.trim()?.takeIf { it.isNotEmpty() },
                    venue.capacity
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.let { stringResource(R.string.capacity, it) },
                )

            WearScreenList(modifier = modifier) {
                item(key = "header") {
                    WearScreenTitle(title = venue.name)
                }

                snapshot.visibleError?.let { refreshError ->
                    item(key = "refresh-error") {
                        WearRetryCard(
                            error = refreshError,
                            onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        )
                    }
                }

                if (addressLines.isNotEmpty()) {
                    item(key = "address") {
                        Text(
                            text = addressLines.joinToString("\n"),
                            fontSize = 12.sp,
                            color = WearColors.OnSurfaceVariant,
                            textAlign = TextAlign.Center,
                            modifier =
                                Modifier
                                    .fillMaxWidth()
                                    .minimumVerticalContentPadding(
                                        TextDefaults.minimumTopListContentPadding,
                                        TextDefaults.minimumBottomListContentPadding,
                                    ).padding(horizontal = 6.dp),
                        )
                    }
                }

                if (geoUri != null) {
                    item(key = "venue-map") {
                        val transformationSpec = rememberTransformationSpec()
                        Button(
                            onClick = {
                                val intent = Intent(Intent.ACTION_VIEW, geoUri.toUri())
                                try {
                                    context.startActivity(intent)
                                } catch (_: Throwable) {
                                    // Maps app may be absent on minimal Wear emulators.
                                }
                            },
                            icon = {
                                Icon(
                                    imageVector = Icons.Default.LocationOn,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                            },
                            label = { Text(text = stringResource(R.string.open_in_maps)) },
                            modifier =
                                Modifier
                                    .fillMaxWidth()
                                    .testTag("venue-map")
                                    .transformedHeight(this, transformationSpec)
                                    .minimumVerticalContentPadding(ButtonDefaults.minimumVerticalListContentPadding),
                            transformation = SurfaceTransformation(transformationSpec),
                        )
                    }
                }

                if (upcomingMonths.isNotEmpty()) {
                    item(key = "upcoming-heading") {
                        WearSectionLabel(title = stringResource(R.string.recommended_shows))
                    }
                    wearShowMonthSections(
                        months = upcomingMonths,
                        filter = upcomingFilter,
                        onShowClick = { show -> onNavigate(WearRoute.ShowDetail(show.id, show.headline)) },
                        keyPrefix = "upcoming",
                    )
                    if (upcomingHasNext) {
                        item(key = "view-all-upcoming") {
                            WearListButton(
                                onClick = { onNavigate(WearRoute.Shows(upcomingFilter, headerName = venue.name)) },
                                title = stringResource(R.string.view_all),
                                modifier = Modifier.testTag("view-all-upcoming"),
                            )
                        }
                    }
                }

                if (attendedMonths.isNotEmpty()) {
                    item(key = "attended-heading") {
                        WearSectionLabel(
                            title =
                                "${stringResource(R.string.attended)} · ${
                                    pluralStringResource(R.plurals.show_count, attendedCount, attendedCount)
                                }",
                        )
                    }
                    wearShowMonthSections(
                        months = attendedMonths,
                        filter = historyFilter,
                        onShowClick = { show -> onNavigate(WearRoute.ShowDetail(show.id, show.headline)) },
                        keyPrefix = "attended",
                    )
                    if (attendedHasNext) {
                        item(key = "view-all-history") {
                            WearListButton(
                                onClick = { onNavigate(WearRoute.Shows(historyFilter, headerName = venue.name)) },
                                title = stringResource(R.string.view_all),
                                modifier = Modifier.testTag("view-all-history"),
                            )
                        }
                    }
                }
            }
        }
    }
}
