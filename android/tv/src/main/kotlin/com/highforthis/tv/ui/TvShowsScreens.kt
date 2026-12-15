package com.highforthis.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.Button
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import coil3.compose.AsyncImage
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
import com.highforthis.core.model.ArtworkTemplate
import com.highforthis.core.model.DateFormats
import com.highforthis.core.model.Directions
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.ShowMonth
import com.highforthis.core.model.headline
import com.highforthis.core.model.headlinerArtworkTemplate
import com.highforthis.core.model.heroArtworkTemplate
import com.highforthis.core.model.rowWords
import com.highforthis.core.model.venueDay
import java.util.Locale
import kotlinx.coroutines.launch

@Composable
fun TvShowsScreen(
    client: HighForThisClient,
    initialFilter: ShowFilter,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
    retainedFeed: ShowFeed? = null,
    headerName: String? = null,
) {
    var selectedYear by rememberSaveable(initialFilter) { mutableStateOf(initialFilter.year) }
    var showYearDialog by remember { mutableStateOf(false) }
    val activeFilter = remember(initialFilter, selectedYear) { initialFilter.copy(year = selectedYear) }
    val feed =
        retainedFeed
            ?: remember(client, initialFilter.kind, initialFilter.artist, initialFilter.venue) {
                Feeds.shows(client)
            }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus(start = if (headerName != null) "header" else null)
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(activeFilter, freshnessGeneration) {
        feed.load(activeFilter, generation = freshnessGeneration)
    }

    val months = remember(snapshot.items, locale) { ShowMonth.group(snapshot.items, locale) }
    val availableYears =
        remember(snapshot.years, selectedYear) {
            (snapshot.years + listOfNotNull(selectedYear)).distinct().sortedDescending()
        }
    // A chosen year is known before anything has loaded, when the screen is restored. The list waits for its rows then, or
    // it would lose its place and the row to focus.
    val showYearFilter =
        activeFilter.kind == ShowKind.HISTORY && availableYears.isNotEmpty() &&
            (snapshot.hasLoaded || snapshot.years.isNotEmpty())
    val listTitle =
        stringResource(
            if (activeFilter.kind == ShowKind.UPCOMING) R.string.recommended_shows else R.string.show_history_title,
        )

    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                !snapshot.hasLoaded && snapshot.error != null && !showYearFilter -> {
                    TvLoadFailedView(
                        error = snapshot.error!!,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = headerName != null,
                    )
                }

                !snapshot.hasLoaded && !showYearFilter -> {
                    TvLoadingView(modifier = Modifier.align(Alignment.Center))
                }

                else -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus).focusRestorer(),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (headerName != null) {
                            item(key = "header") {
                                TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "header")) {
                                    TvDetailHeader(
                                        eyebrow = listTitle,
                                        title = headerName,
                                    )
                                }
                            }
                        }

                        // On TV, History's year filter is the list's first focusable row.
                        if (showYearFilter) {
                            item(key = "year-filter-row") {
                                val currentLabel =
                                    when {
                                        selectedYear != null -> selectedYear.toString()
                                        activeFilter.isByYear && availableYears.isNotEmpty() -> availableYears.first().toString()
                                        else -> stringResource(R.string.all_years)
                                    }
                                TvPlatter(
                                    onClick = { showYearDialog = true },
                                    modifier = Modifier.testTag("year-filter"),
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.CalendarMonth,
                                            contentDescription = null,
                                            tint = TvColors.Accent,
                                        )
                                        Text(
                                            text = "${stringResource(R.string.filter_by_year)}: $currentLabel",
                                            fontSize = 18.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }

                        if (!snapshot.hasLoaded && snapshot.error != null) {
                            item(key = "error") {
                                Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                    TvLoadFailedView(
                                        error = snapshot.error!!,
                                        onRetry = { scope.launch { feed.retry() } },
                                    )
                                }
                            }
                        } else if (!snapshot.hasLoaded) {
                            item(key = "loading") {
                                Box(modifier = Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                                    TvLoadingView()
                                }
                            }
                        } else if (months.isEmpty()) {
                            item(key = "empty") {
                                TvFocusableReadingBlock {
                                    TvEmptyView(
                                        icon = Icons.Default.Mic,
                                        message =
                                            stringResource(
                                                if (activeFilter.kind == ShowKind.UPCOMING) {
                                                    R.string.no_recommended_shows
                                                } else {
                                                    R.string.no_shows
                                                },
                                            ),
                                    )
                                }
                            }
                        } else {
                            tvShowMonthSections(
                                months = months,
                                filter = activeFilter,
                                focus = focus,
                                onShowClick = { show ->
                                    onNavigate(TvRoute.ShowDetail(id = show.id, title = show.headline))
                                },
                            )
                        }

                        if (snapshot.hasNextPage) {
                            item(key = "load-more") {
                                TvLoadMorePlatter(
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

        if (snapshot.hasLoaded && snapshot.error != null) {
            TvRetryBanner(
                error = snapshot.error!!,
                onRetry = { scope.launch { feed.retry() } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }

    if (showYearDialog) {
        Dialog(onDismissRequest = { showYearDialog = false }) {
            Column(
                modifier =
                    Modifier
                        .widthIn(min = 320.dp, max = 420.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(TvColors.Background)
                        .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                TvSectionHeading(title = stringResource(R.string.filter_by_year))
                LazyColumn(
                    modifier = Modifier.heightIn(max = 360.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (!activeFilter.isByYear) {
                        item(key = "all-years") {
                            TvPlatter(
                                onClick = {
                                    selectedYear = null
                                    showYearDialog = false
                                },
                            ) {
                                Text(text = stringResource(R.string.all_years), fontSize = 18.sp)
                            }
                        }
                    }
                    itemsIndexed(items = availableYears, key = { _, year -> "year-$year" }) { index, year ->
                        TvPlatter(
                            onClick = {
                                selectedYear = if (activeFilter.isByYear && index == 0) null else year
                                showYearDialog = false
                            },
                            modifier = Modifier.testTag("year-option-$year"),
                        ) {
                            Text(text = year.toString(), fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

private fun LazyListScope.tvShowMonthSections(
    months: List<ShowMonth>,
    filter: ShowFilter,
    focus: TvScreenFocus,
    onShowClick: (ShowList_show) -> Unit,
    keyPrefix: String = "tv-shows",
) {
    for (month in months) {
        item(key = "$keyPrefix-month-${month.id}") {
            val locale = LocalLocale.current.platformLocale
            Text(
                text = month.heading(locale),
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                color = TvColors.Accent,
                modifier = Modifier.padding(top = 18.dp, bottom = 6.dp),
            )
        }
        items(items = month.shows, key = { "$keyPrefix-${it.id}" }) { show ->
            val key = "$keyPrefix-${show.id}"
            TvShowRow(
                show = show,
                filter = filter,
                onClick = {
                    focus.leaveFrom(key)
                    onShowClick(show)
                },
                modifier = Modifier.tvFocusRow(focus, key),
            )
        }
    }
}

@Composable
private fun TvShowRow(
    show: ShowList_show,
    filter: ShowFilter,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val words = remember(show, filter) { show.rowWords(filter) }
    val day = remember(show.schedule.localDate) { show.venueDay }
    TvPlatter(
        onClick = onClick,
        modifier = modifier.testTag("show-${show.id}"),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (day != null) {
                TvDateBadge(venueDay = day)
            }
            if (words.hasPicture) {
                TvArtistAvatar(artwork = show.headlinerArtworkTemplate(), size = 54.dp)
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(text = words.title, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                if (!words.detail.isNullOrBlank()) {
                    Text(text = words.detail!!, fontSize = 16.sp, color = TvColors.OnSurfaceVariant)
                }
            }
        }
    }
}

private fun LazyListScope.tvDatedShowsSection(
    sectionTitle: String,
    sectionNote: String?,
    shows: List<ShowList_show>,
    hasNextPage: Boolean,
    filter: ShowFilter,
    focus: TvScreenFocus,
    viewAllTag: String,
    onShowClick: (ShowList_show) -> Unit,
    onViewAllClick: () -> Unit,
    keyPrefix: String,
    locale: Locale,
) {
    if (shows.isEmpty()) return
    item(key = "$keyPrefix-heading") {
        TvSectionHeading(title = sectionTitle, note = sectionNote)
    }
    tvShowMonthSections(
        months = ShowMonth.group(shows, locale),
        filter = filter,
        focus = focus,
        onShowClick = onShowClick,
        keyPrefix = keyPrefix,
    )
    if (hasNextPage) {
        val viewAllKey = "$keyPrefix-view-all"
        item(key = viewAllKey) {
            Button(
                onClick = {
                    focus.leaveFrom(viewAllKey)
                    onViewAllClick()
                },
                modifier = Modifier.tvFocusRow(focus, viewAllKey).testTag(viewAllTag),
            ) {
                Text(text = stringResource(R.string.view_all_shows))
            }
        }
    }
}

@Composable
fun TvShowDetailScreen(
    client: HighForThisClient,
    showId: String,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        remember(client) {
            QueryState<String, ShowQuery.Data> { id, policy ->
                client.data(ShowQuery(id = id), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus(start = "intro")
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(showId, freshnessGeneration) {
        queryState.load(showId, generation = freshnessGeneration)
    }

    val show = snapshot.data?.show
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                snapshot.data == null && snapshot.visibleError != null -> {
                    TvLoadFailedView(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(showId, refresh = true) } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = true,
                    )
                }

                snapshot.data == null -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                snapshot.data != null && show == null -> {
                    TvNotFoundView(Modifier.align(Alignment.Center))
                }

                show != null -> {
                    val hero = remember(show) { show.heroArtworkTemplate() }
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item(key = "intro") {
                            TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "intro")) {
                                TvDetailIntroRow(
                                    hero = hero,
                                    header = {
                                        TvDetailHeader(
                                            eyebrow =
                                                DateFormats.venueScheduleLabel(
                                                    show.schedule.localDate,
                                                    show.schedule.localTime,
                                                    locale,
                                                ),
                                            title = show.headline,
                                        )
                                    },
                                )
                            }
                        }

                        items(items = show.artists, key = { "artist-${it.id}" }) { artist ->
                            val artistKey = "artist-${artist.id}"
                            TvPlatter(
                                onClick = {
                                    focus.leaveFrom(artistKey)
                                    onNavigate(TvRoute.ArtistDetail(artist.slug, artist.name))
                                },
                                modifier = Modifier.tvFocusRow(focus, artistKey).testTag("artist-${artist.slug}"),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    Icon(Icons.Default.Mic, contentDescription = null, tint = TvColors.Accent)
                                    Column {
                                        TvEyebrow(text = stringResource(R.string.artist))
                                        Text(text = artist.name, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }

                        val venueKey = "venue-${show.venue.id}"
                        item(key = venueKey) {
                            TvPlatter(
                                onClick = {
                                    focus.leaveFrom(venueKey)
                                    onNavigate(TvRoute.VenueDetail(show.venue.slug, show.venue.name))
                                },
                                modifier = Modifier.tvFocusRow(focus, venueKey).testTag("venue-${show.venue.slug}"),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                                ) {
                                    Icon(Icons.Default.LocationOn, contentDescription = null, tint = TvColors.Accent)
                                    Column {
                                        TvEyebrow(text = stringResource(R.string.venue))
                                        Text(text = show.venue.name, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (snapshot.data != null && snapshot.visibleError != null) {
            TvRetryBanner(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(showId, refresh = true) } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
fun TvArtistDetailScreen(
    client: HighForThisClient,
    slug: String,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        remember(client) {
            QueryState<String, ArtistQuery.Data> { artistSlug, policy ->
                client.data(ArtistQuery(slug = artistSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus(start = "intro")
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val artist = snapshot.data?.artist
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                snapshot.data == null && snapshot.visibleError != null -> {
                    TvLoadFailedView(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = true,
                    )
                }

                snapshot.data == null -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                snapshot.data != null && artist == null -> {
                    TvNotFoundView(Modifier.align(Alignment.Center))
                }

                artist != null -> {
                    val hero = remember(artist) { ArtworkTemplate.from(artist.appleMusic?.artwork?.artwork_artwork) }
                    val upcomingShows =
                        remember(snapshot.data?.shows) {
                            snapshot.data
                                ?.shows
                                ?.datedShowsSection_shows
                                ?.edges
                                ?.map { it.node.showList_show }
                                .orEmpty()
                        }
                    val upcomingHasMore =
                        snapshot.data
                            ?.shows
                            ?.datedShowsSection_shows
                            ?.pageInfo
                            ?.hasNextPage == true
                    val attendedShows =
                        remember(snapshot.data?.attended) {
                            snapshot.data
                                ?.attended
                                ?.datedShowsSection_shows
                                ?.edges
                                ?.map { it.node.showList_show }
                                .orEmpty()
                        }
                    val attendedHasMore =
                        snapshot.data
                            ?.attended
                            ?.datedShowsSection_shows
                            ?.pageInfo
                            ?.hasNextPage == true
                    val attendedCount = snapshot.data?.attended?.count ?: attendedShows.size
                    val upcomingTitle = stringResource(R.string.recommended_shows)
                    val attendedTitle = stringResource(R.string.attended)
                    val attendedNote = pluralStringResource(R.plurals.show_count, attendedCount, attendedCount)

                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item(key = "intro") {
                            TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "intro")) {
                                TvDetailIntroRow(
                                    hero = hero,
                                    header = {
                                        TvDetailHeader(
                                            eyebrow = stringResource(R.string.artist),
                                            title = artist.name,
                                        )
                                    },
                                )
                            }
                        }

                        tvDatedShowsSection(
                            sectionTitle = upcomingTitle,
                            sectionNote = null,
                            shows = upcomingShows,
                            hasNextPage = upcomingHasMore,
                            filter = ShowFilter(kind = ShowKind.UPCOMING, artist = slug),
                            focus = focus,
                            viewAllTag = "view-all-upcoming",
                            onShowClick = { show -> onNavigate(TvRoute.ShowDetail(show.id, show.headline)) },
                            onViewAllClick = {
                                onNavigate(
                                    TvRoute.ShowsFiltered(
                                        filter = ShowFilter(kind = ShowKind.UPCOMING, artist = slug),
                                        headerName = artist.name,
                                    ),
                                )
                            },
                            keyPrefix = "tv-artist-upcoming",
                            locale = locale,
                        )

                        tvDatedShowsSection(
                            sectionTitle = attendedTitle,
                            sectionNote = attendedNote,
                            shows = attendedShows,
                            hasNextPage = attendedHasMore,
                            filter = ShowFilter(kind = ShowKind.HISTORY, artist = slug),
                            focus = focus,
                            viewAllTag = "view-all-history",
                            onShowClick = { show -> onNavigate(TvRoute.ShowDetail(show.id, show.headline)) },
                            onViewAllClick = {
                                onNavigate(
                                    TvRoute.ShowsFiltered(
                                        filter = ShowFilter(kind = ShowKind.HISTORY, artist = slug),
                                        headerName = artist.name,
                                    ),
                                )
                            },
                            keyPrefix = "tv-artist-attended",
                            locale = locale,
                        )
                    }
                }
            }
        }

        if (snapshot.data != null && snapshot.visibleError != null) {
            TvRetryBanner(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
fun TvVenueDetailScreen(
    client: HighForThisClient,
    slug: String,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val queryState =
        remember(client) {
            QueryState<String, VenueQuery.Data> { venueSlug, policy ->
                client.data(VenueQuery(slug = venueSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus(start = "intro")
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val venue = snapshot.data?.venue
    Column(modifier = modifier.fillMaxSize()) {
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                snapshot.data == null && snapshot.visibleError != null -> {
                    TvLoadFailedView(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = true,
                    )
                }

                snapshot.data == null -> {
                    TvLoadingView(Modifier.align(Alignment.Center))
                }

                snapshot.data != null && venue == null -> {
                    TvNotFoundView(Modifier.align(Alignment.Center))
                }

                venue != null -> {
                    val coords = venue.coordinates
                    val hasCoords = Directions.hasValidCoordinates(coords?.latitude, coords?.longitude)
                    val upcomingShows =
                        remember(snapshot.data?.shows) {
                            snapshot.data
                                ?.shows
                                ?.datedShowsSection_shows
                                ?.edges
                                ?.map { it.node.showList_show }
                                .orEmpty()
                        }
                    val upcomingHasMore =
                        snapshot.data
                            ?.shows
                            ?.datedShowsSection_shows
                            ?.pageInfo
                            ?.hasNextPage == true
                    val attendedShows =
                        remember(snapshot.data?.attended) {
                            snapshot.data
                                ?.attended
                                ?.datedShowsSection_shows
                                ?.edges
                                ?.map { it.node.showList_show }
                                .orEmpty()
                        }
                    val attendedHasMore =
                        snapshot.data
                            ?.attended
                            ?.datedShowsSection_shows
                            ?.pageInfo
                            ?.hasNextPage == true
                    val attendedCount = snapshot.data?.attended?.count ?: attendedShows.size
                    val upcomingTitle = stringResource(R.string.recommended_shows)
                    val attendedTitle = stringResource(R.string.attended)
                    val attendedNote = pluralStringResource(R.plurals.show_count, attendedCount, attendedCount)

                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 24.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item(key = "intro") {
                            TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "intro")) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(28.dp),
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    if (hasCoords) {
                                        TvVenueStaticMap(
                                            latitude = coords!!.latitude!!,
                                            longitude = coords.longitude!!,
                                        )
                                    }
                                    TvDetailHeader(
                                        eyebrow = stringResource(R.string.venue),
                                        title = venue.name,
                                        details = {
                                            venue.address?.takeIf { it.isNotBlank() }?.let { address ->
                                                Text(text = address, fontSize = 18.sp, color = TvColors.OnSurfaceVariant)
                                            }
                                            venue.capacity?.takeIf { it.isNotBlank() }?.let { capacity ->
                                                Text(
                                                    text = stringResource(R.string.capacity, capacity),
                                                    fontSize = 16.sp,
                                                    color = TvColors.OnSurfaceVariant,
                                                )
                                            }
                                        },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }

                        tvDatedShowsSection(
                            sectionTitle = upcomingTitle,
                            sectionNote = null,
                            shows = upcomingShows,
                            hasNextPage = upcomingHasMore,
                            filter = ShowFilter(kind = ShowKind.UPCOMING, venue = slug),
                            focus = focus,
                            viewAllTag = "view-all-upcoming",
                            onShowClick = { show -> onNavigate(TvRoute.ShowDetail(show.id, show.headline)) },
                            onViewAllClick = {
                                onNavigate(
                                    TvRoute.ShowsFiltered(
                                        filter = ShowFilter(kind = ShowKind.UPCOMING, venue = slug),
                                        headerName = venue.name,
                                    ),
                                )
                            },
                            keyPrefix = "tv-venue-upcoming",
                            locale = locale,
                        )

                        tvDatedShowsSection(
                            sectionTitle = attendedTitle,
                            sectionNote = attendedNote,
                            shows = attendedShows,
                            hasNextPage = attendedHasMore,
                            filter = ShowFilter(kind = ShowKind.HISTORY, venue = slug),
                            focus = focus,
                            viewAllTag = "view-all-history",
                            onShowClick = { show -> onNavigate(TvRoute.ShowDetail(show.id, show.headline)) },
                            onViewAllClick = {
                                onNavigate(
                                    TvRoute.ShowsFiltered(
                                        filter = ShowFilter(kind = ShowKind.HISTORY, venue = slug),
                                        headerName = venue.name,
                                    ),
                                )
                            },
                            keyPrefix = "tv-venue-attended",
                            locale = locale,
                        )
                    }
                }
            }
        }

        if (snapshot.data != null && snapshot.visibleError != null) {
            TvRetryBanner(
                error = snapshot.visibleError!!,
                onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

@Composable
private fun TvDetailIntroRow(
    hero: ArtworkTemplate?,
    header: @Composable () -> Unit,
    modifier: Modifier = Modifier,
) {
    val density = LocalDensity.current.density
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(28.dp),
        verticalAlignment = Alignment.Top,
    ) {
        if (hero != null) {
            val url = remember(hero, density) { hero.fillingSquare(260f, density) }
            Box(
                modifier =
                    Modifier
                        .size(260.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(TvColors.Surface),
            ) {
                if (url != null) {
                    AsyncImage(
                        model = url,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }
        Box(modifier = Modifier.weight(1f)) {
            header()
        }
    }
}
