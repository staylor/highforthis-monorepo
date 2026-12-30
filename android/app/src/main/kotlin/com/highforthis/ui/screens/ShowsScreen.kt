package com.highforthis.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.retain.retain
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFeed
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.DatedShows
import com.highforthis.core.model.ShowMonth
import com.highforthis.core.model.headline
import com.highforthis.core.model.headlinerArtworkTemplate
import com.highforthis.core.model.rowWords
import com.highforthis.core.model.venueDay
import com.highforthis.ui.Route
import com.highforthis.ui.components.ArtistAvatar
import com.highforthis.ui.components.BackButton
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.DateBadge
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.EmptyStateView
import com.highforthis.ui.components.IconTooltip
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadMoreRow
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.SectionHeading
import com.highforthis.ui.components.TabActions
import com.highforthis.ui.components.YearFilterButton
import com.highforthis.ui.components.isLargeText
import com.highforthis.ui.components.withoutBottom
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShowsScreen(
    client: HighForThisClient,
    filter: ShowFilter,
    onSelectYear: (Int?) -> Unit,
    freshnessGeneration: Int,
    statsHasOwnTab: Boolean,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
    retainedFeed: ShowFeed? = null,
    headerName: String? = null,
    selectedShowId: String? = null,
    onHistory: (() -> Unit)? = null,
    onSearch: (() -> Unit)? = null,
    onBack: (() -> Unit)? = null,
) {
    val feed =
        retainedFeed
            ?: retain(client, filter.kind, filter.artist, filter.venue) {
                Feeds.shows(client)
            }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(filter, freshnessGeneration) {
        feed.load(filter, generation = freshnessGeneration)
    }

    val listTitle =
        stringResource(
            if (filter.kind == ShowKind.UPCOMING) R.string.recommended_shows else R.string.show_history_title,
        )
    val showBarTitle by remember(headerName, snapshot.hasLoaded) {
        derivedStateOf {
            headerName == null || !snapshot.hasLoaded || listState.firstVisibleItemIndex > 0
        }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "shows-bar-title",
    )

    val months = remember(snapshot.items, locale) { ShowMonth.group(snapshot.items, locale) }
    val showYearFilter = filter.kind == ShowKind.HISTORY && (snapshot.years.isNotEmpty() || filter.year != null)
    val showStatsAction = filter.isByYear && !statsHasOwnTab && headerName == null

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = {
                    Column(modifier = Modifier.graphicsLayer { alpha = barTitleAlpha }) {
                        Text(
                            // With every button a phone's bar can have, only the tab's shorter name has room beside them.
                            text = headerName ?: if (showStatsAction) stringResource(R.string.show_history) else listTitle,
                            autoSize =
                                if (showStatsAction) {
                                    TextAutoSize.StepBased(minFontSize = 16.sp, maxFontSize = MaterialTheme.typography.titleLarge.fontSize)
                                } else {
                                    null
                                },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        if (headerName != null) {
                            Text(
                                text = listTitle,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                },
                navigationIcon = {
                    if (onBack != null) {
                        BackButton(onBack)
                    }
                },
                actions = {
                    if (showYearFilter) {
                        YearFilterButton(
                            years = snapshot.years,
                            selectedYear = filter.year,
                            includeAllYears = !filter.isByYear,
                            onSelectYear = onSelectYear,
                        )
                    }
                    if (showStatsAction) {
                        val statsLabel = stringResource(R.string.stats)
                        IconTooltip(text = statsLabel, below = true) {
                            IconButton(
                                onClick = { onNavigate(Route.Stats) },
                                modifier = Modifier.testTag("show-stats"),
                            ) {
                                Icon(imageVector = Icons.Default.BarChart, contentDescription = statsLabel)
                            }
                        }
                    }
                    if (onHistory != null) {
                        val historyLabel = stringResource(R.string.show_history)
                        IconTooltip(text = historyLabel, below = true) {
                            IconButton(
                                onClick = onHistory,
                                modifier = Modifier.testTag("show-history"),
                            ) {
                                Icon(imageVector = Icons.Default.History, contentDescription = historyLabel)
                            }
                        }
                    }
                    if (onBack == null) {
                        TabActions(onSearch)
                    }
                },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        val isRefreshing = snapshot.isLoading && snapshot.hasLoaded && !snapshot.isLoadingMore
        PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = { scope.launch { feed.load(filter, refresh = true) } },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom()),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                when {
                    !snapshot.hasLoaded && snapshot.error != null -> {
                        LoadFailedView(
                            error = snapshot.error!!,
                            onRetry = { scope.launch { feed.retry() } },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    !snapshot.hasLoaded -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    else -> {
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = bottomInset + if (snapshot.error != null) 88.dp else 24.dp),
                        ) {
                            if (headerName != null) {
                                item(key = "filtered-header") {
                                    DetailHeader(
                                        eyebrow = listTitle,
                                        title = headerName,
                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                                    )
                                }
                            }

                            if (months.isEmpty()) {
                                item(key = "empty") {
                                    EmptyStateView(
                                        icon = Icons.Default.Mic,
                                        message =
                                            stringResource(
                                                if (filter.kind == ShowKind.UPCOMING) {
                                                    R.string.no_recommended_shows
                                                } else {
                                                    R.string.no_shows
                                                },
                                            ),
                                        modifier = Modifier.padding(top = 48.dp),
                                    )
                                }
                            } else {
                                showMonthSections(
                                    months = months,
                                    filter = filter,
                                    onShowClick = { show ->
                                        onNavigate(Route.ShowDetail(id = show.id, title = show.headline))
                                    },
                                    selectedShowId = selectedShowId,
                                )
                            }

                            if (snapshot.hasNextPage) {
                                item(key = "load-more") {
                                    LoadMoreRow(
                                        isLoading = snapshot.isLoadingMore,
                                        enabled = !snapshot.isLoading && snapshot.error == null,
                                        onLoadMore = { scope.launch { feed.loadMore() } },
                                    )
                                }
                            }
                        }
                    }
                }

                if (snapshot.hasLoaded && snapshot.error != null) {
                    RetryBanner(
                        error = snapshot.error!!,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}

fun LazyListScope.showMonthSections(
    months: List<ShowMonth>,
    filter: ShowFilter,
    onShowClick: (ShowList_show) -> Unit,
    keyPrefix: String = "shows",
    selectedShowId: String? = null,
) {
    for (month in months) {
        item(key = "$keyPrefix-month-${month.id}") {
            val locale = LocalLocale.current.platformLocale
            Text(
                text = month.heading(locale),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.primary,
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 6.dp),
            )
        }
        items(
            items = month.shows,
            key = { "$keyPrefix-${it.id}" },
        ) { show ->
            ShowListRow(
                show = show,
                filter = filter,
                onClick = { onShowClick(show) },
                selected = show.id == selectedShowId,
            )
        }
    }
}

/** A detail screen's shows under their months, and View All if there are more than it loaded. */
fun LazyListScope.datedShowsSection(
    shows: DatedShows,
    filter: ShowFilter,
    headerName: String,
    onNavigate: (Route) -> Unit,
    count: Int? = null,
) {
    if (shows.isEmpty) return
    val kind = filter.kind.name.lowercase()
    val shownCount = if (filter.kind == ShowKind.HISTORY) count ?: shows.loadedCount else count
    item(key = "$kind-heading") {
        SectionHeading(
            title = stringResource(if (filter.kind == ShowKind.UPCOMING) R.string.recommended_shows else R.string.attended),
            note = shownCount?.let { pluralStringResource(R.plurals.show_count, it, it) },
            modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 4.dp),
        )
    }
    showMonthSections(
        months = shows.months,
        filter = filter,
        onShowClick = { show -> onNavigate(Route.ShowDetail(id = show.id, title = show.headline)) },
        keyPrefix = kind,
    )
    if (shows.hasNextPage) {
        item(key = "$kind-view-all") {
            Box(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp),
            ) {
                TextButton(
                    onClick = { onNavigate(Route.ShowsFiltered(filter = filter, headerName = headerName)) },
                    modifier = Modifier.testTag("view-all-$kind"),
                ) {
                    Text(text = stringResource(R.string.view_all_shows))
                }
            }
        }
    }
}

@Composable
fun ShowListRow(
    show: ShowList_show,
    filter: ShowFilter,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    selected: Boolean = false,
) {
    val words = remember(show, filter) { show.rowWords(filter) }
    val day = remember(show.schedule.localDate) { show.venueDay }
    val largeText = isLargeText()
    val locale = LocalLocale.current.platformLocale

    ClickableListRow(
        onClick = onClick,
        modifier = modifier.testTag("show-${show.id}"),
        selected = selected,
    ) {
        if (largeText) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (words.hasPicture) {
                    ArtistAvatar(
                        artwork = show.headlinerArtworkTemplate(),
                        size = 64.dp,
                    )
                }
                RowLabel(
                    eyebrow = day?.fullDate(locale),
                    title = words.title,
                    detail = words.detail,
                )
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (day != null) {
                    DateBadge(venueDay = day)
                }
                if (words.hasPicture) {
                    ArtistAvatar(
                        artwork = show.headlinerArtworkTemplate(),
                        size = 44.dp,
                    )
                }
                RowLabel(
                    title = words.title,
                    detail = words.detail,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}
