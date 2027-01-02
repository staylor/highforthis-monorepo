package com.highforthis.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SearchOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SearchBarDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.retain.retain
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.ArtworkTemplate
import com.highforthis.core.model.LiveSearch
import com.highforthis.core.model.LocaleFormats
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchGroup
import com.highforthis.core.model.SearchMatches
import com.highforthis.core.model.SearchResult
import com.highforthis.core.model.StatsEntity
import com.highforthis.core.model.headline
import com.highforthis.core.model.headlinerArtworkTemplate
import com.highforthis.core.model.venueDay
import com.highforthis.ui.Route
import com.highforthis.ui.components.ArtistAvatar
import com.highforthis.ui.components.AsTyped
import com.highforthis.ui.components.BackButton
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.EmptyStateView
import com.highforthis.ui.components.IconTooltip
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadMoreRow
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.SectionHeading
import com.highforthis.ui.components.SettingsMenu
import com.highforthis.ui.components.isLargeText
import com.highforthis.ui.components.withoutBottom
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/**
 * Search: a box, and as the reader types, the first few of each kind of thing that matches, as the website's search page
 * has them. [opened] is what is beside it, if the window has room for that.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchScreen(
    client: HighForThisClient,
    wantsFocus: Boolean,
    onFocused: () -> Unit,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
    opened: Route? = null,
    onBack: (() -> Unit)? = null,
) {
    val box = rememberTextFieldState()
    val search = retain(client) { LiveSearch.of(client) }
    val snapshot by search.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    // Another search starts at the top of its results, and coming back to this one at the place it was left.
    val listState = rememberSaveable(snapshot.text, saver = LazyListState.Saver) { LazyListState() }
    var isRefreshing by remember { mutableStateOf(false) }
    val reload: () -> Unit = { scope.launch { search.reload(box.text.toString()) } }
    var openPlaceId by rememberSaveable { mutableStateOf<String?>(null) }

    // Each letter cancels the search for the letters before it.
    LaunchedEffect(box, search, freshnessGeneration) {
        snapshotFlow { box.text.toString() }.collectLatest { search.type(it, generation = freshnessGeneration) }
    }

    // The keyboard would cover the results that the reader is scrolling through.
    val isDragged by listState.interactionSource.collectIsDraggedAsState()
    LaunchedEffect(isDragged) {
        if (isDragged) keyboard?.hide()
    }

    Scaffold(
        modifier = modifier,
        topBar = {
            SearchTopBar(
                box = box,
                wantsFocus = wantsFocus,
                onFocused = onFocused,
                onSearch = { keyboard?.hide() },
                onBack = onBack,
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        Box(
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom())
                    .imePadding(),
        ) {
            val matches = snapshot.matches
            if (matches != null && matches.groups.isNotEmpty()) {
                PullToRefreshBox(
                    isRefreshing = isRefreshing,
                    onRefresh = {
                        scope.launch {
                            isRefreshing = true
                            try {
                                search.reload(box.text.toString())
                            } finally {
                                isRefreshing = false
                            }
                        }
                    },
                    modifier = Modifier.fillMaxSize(),
                ) {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(bottom = bottomInset + if (snapshot.error != null) 88.dp else 24.dp),
                    ) {
                        searchMatches(
                            matches = matches,
                            text = snapshot.text,
                            wideLayout = wideLayout,
                            opened = opened,
                            onNavigate = { route ->
                                keyboard?.hide()
                                onNavigate(route)
                            },
                            onOpenPlace = { id ->
                                keyboard?.hide()
                                openPlaceId = id
                            },
                        )
                    }
                }
            } else {
                // The keyboard can leave this little room, above all in a phone on its side.
                Column(
                    modifier =
                        Modifier
                            .align(Alignment.Center)
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState()),
                ) {
                    val error = snapshot.error
                    when {
                        matches != null -> {
                            EmptyStateView(Icons.Default.SearchOff, stringResource(R.string.search_nothing, snapshot.text))
                        }

                        error != null -> {
                            LoadFailedView(error = error, onRetry = reload)
                        }

                        snapshot.isLoading -> {
                            LoadingStateView()
                        }

                        else -> {
                            EmptyStateView(Icons.Default.Search, stringResource(R.string.search_hint))
                        }
                    }
                }
            }

            val error = snapshot.error
            if (matches != null && error != null) {
                RetryBanner(
                    error = error,
                    onRetry = reload,
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                )
            }
        }
        OpenedPlace(
            id = openPlaceId,
            results = remember(snapshot.matches) { snapshot.matches?.groups?.flatMap { it.results } },
            onDismiss = { openPlaceId = null },
        )
    }
}

/** The sheet of the place with this [id], one of the [results], which are null until they've loaded. */
@Composable
private fun OpenedPlace(
    id: String?,
    results: List<SearchResult>?,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (id == null) return
    val place = remember(id, results) { results?.firstNotNullOfOrNull { (it as? SearchResult.Place)?.place?.takeIf { it.id == id } } }
    if (place != null) {
        PlaceSheet(places = listOf(place), onChoose = {}, onDismiss = onDismiss, modifier = modifier)
    } else {
        // One that a refresh took away doesn't open again if another brings it back.
        LaunchedEffect(results) { if (results != null) onDismiss() }
    }
}

/**
 * The box to type in, where other screens have their title. There's nothing to do on this screen but type, so while the
 * box is empty the screen opens ready for that.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SearchTopBar(
    box: TextFieldState,
    wantsFocus: Boolean,
    onFocused: () -> Unit,
    onSearch: () -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(R.string.search)
    val focusRequester = remember { FocusRequester() }
    LaunchedEffect(focusRequester, wantsFocus) {
        if (wantsFocus || box.text.isEmpty()) focusRequester.requestFocus()
        if (wantsFocus) onFocused()
    }
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .windowInsetsPadding(TopAppBarDefaults.windowInsets)
                .padding(horizontal = 4.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onBack != null) {
            BackButton(onBack)
        } else {
            Spacer(modifier = Modifier.width(12.dp))
        }
        Box(modifier = Modifier.weight(1f)) {
            AsTyped {
                TextField(
                    state = box,
                    modifier =
                        Modifier
                            .fillMaxWidth()
                            .focusRequester(focusRequester)
                            .semantics { contentDescription = label }
                            .testTag("search-box"),
                    placeholder = { Text(text = label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    leadingIcon = { Icon(imageVector = Icons.Default.Search, contentDescription = null) },
                    trailingIcon = {
                        if (box.text.isNotEmpty()) {
                            val clear = stringResource(R.string.clear_search)
                            IconTooltip(text = clear, below = true) {
                                IconButton(
                                    onClick = {
                                        box.clearText()
                                        focusRequester.requestFocus()
                                    },
                                    modifier = Modifier.testTag("clear-search"),
                                ) {
                                    Icon(imageVector = Icons.Default.Close, contentDescription = clear)
                                }
                            }
                        }
                    },
                    keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search),
                    onKeyboardAction = { onSearch() },
                    lineLimits = TextFieldLineLimits.SingleLine,
                    shape = SearchBarDefaults.inputFieldShape,
                    colors =
                        TextFieldDefaults.colors(
                            focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            focusedIndicatorColor = Color.Transparent,
                            unfocusedIndicatorColor = Color.Transparent,
                        ),
                )
            }
        }
        if (onBack == null) {
            SettingsMenu()
        } else {
            Spacer(modifier = Modifier.width(12.dp))
        }
    }
}

private fun LazyListScope.searchMatches(
    matches: SearchMatches,
    text: String,
    wideLayout: Boolean,
    opened: Route?,
    onNavigate: (Route) -> Unit,
    onOpenPlace: (String) -> Unit,
) {
    if (matches.isFuzzy) {
        item(key = "closest") {
            Text(
                text = stringResource(R.string.search_closest, text),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp).testTag("search-closest"),
            )
        }
    }
    for (group in matches.groups) {
        item(key = "${group.kind}-heading") {
            SearchGroupHeading(group)
        }
        items(items = group.results, key = { "${group.kind}-${it.id}" }) { result ->
            SearchResultRow(
                result = result,
                wideLayout = wideLayout,
                opened = opened,
                onNavigate = onNavigate,
                onOpenPlace = onOpenPlace,
            )
        }
        if (group.hasMore) {
            item(key = "${group.kind}-all") {
                TextButton(
                    onClick = { onNavigate(Route.SearchResults(SearchFilter(text = text, kind = group.kind))) },
                    modifier =
                        Modifier
                            .padding(horizontal = 8.dp, vertical = 4.dp)
                            .testTag("search-all-${group.kind.name.lowercase()}"),
                ) {
                    Text(text = stringResource(R.string.view_all))
                }
            }
        }
    }
}

/** A kind's name, and how many there are of it. */
@Composable
private fun SearchGroupHeading(
    group: SearchGroup,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 4.dp)
                .semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SectionHeading(title = stringResource(group.kind.title), modifier = Modifier.weight(1f).alignByBaseline())
        Text(
            text = remember(group.count, locale) { LocaleFormats.integerFormat(locale).format(group.count) },
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.alignByBaseline(),
        )
    }
}

/**
 * Every result of one kind, a page at a time. It opens with what was searched for, as an artist's shows open with the
 * artist.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchResultsScreen(
    client: HighForThisClient,
    filter: SearchFilter,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val feed = retain(client, filter) { Feeds.search(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val kindTitle = stringResource(filter.kind.title)
    var openPlaceId by rememberSaveable { mutableStateOf<String?>(null) }

    LaunchedEffect(filter, freshnessGeneration) {
        feed.load(filter, generation = freshnessGeneration)
    }

    val showBarTitle by remember(snapshot.hasLoaded) {
        derivedStateOf { !snapshot.hasLoaded || listState.firstVisibleItemIndex > 0 }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "search-results-bar-title",
    )

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = {
                    Column(modifier = Modifier.graphicsLayer { alpha = barTitleAlpha }) {
                        Text(text = filter.text, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            text = kindTitle,
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                },
                navigationIcon = {
                    if (onBack != null) {
                        BackButton(onBack)
                    }
                },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        PullToRefreshBox(
            isRefreshing = snapshot.isLoading && snapshot.hasLoaded && !snapshot.isLoadingMore,
            onRefresh = { scope.launch { feed.load(filter, refresh = true) } },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom()),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                val error = snapshot.error
                when {
                    !snapshot.hasLoaded && error != null -> {
                        LoadFailedView(
                            error = error,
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
                            contentPadding = PaddingValues(bottom = bottomInset + if (error != null) 88.dp else 24.dp),
                        ) {
                            item(key = "header") {
                                DetailHeader(
                                    eyebrow = kindTitle,
                                    title = filter.text,
                                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                                )
                            }
                            if (snapshot.items.isEmpty()) {
                                item(key = "empty") {
                                    EmptyStateView(
                                        icon = Icons.Default.SearchOff,
                                        message = stringResource(R.string.search_nothing, filter.text),
                                        modifier = Modifier.padding(top = 48.dp),
                                    )
                                }
                            }
                            items(items = snapshot.items, key = { it.id }) { result ->
                                SearchResultRow(
                                    result = result,
                                    wideLayout = wideLayout,
                                    opened = null,
                                    onNavigate = onNavigate,
                                    onOpenPlace = { openPlaceId = it },
                                )
                            }
                            if (snapshot.hasNextPage) {
                                item(key = "load-more") {
                                    LoadMoreRow(
                                        isLoading = snapshot.isLoadingMore,
                                        enabled = !snapshot.isLoading && error == null,
                                        onLoadMore = { scope.launch { feed.loadMore() } },
                                    )
                                }
                            }
                        }
                    }
                }

                if (snapshot.hasLoaded && error != null) {
                    RetryBanner(
                        error = error,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
        OpenedPlace(
            id = openPlaceId,
            results = snapshot.items.takeIf { snapshot.hasLoaded },
            onDismiss = { openPlaceId = null },
        )
    }
}

/**
 * One result. What it opens has its name, so its words say what tells it from others like it: where a venue is, when and
 * where a show was, or what a post or an episode is about.
 */
@Composable
private fun SearchResultRow(
    result: SearchResult,
    wideLayout: Boolean,
    opened: Route?,
    onNavigate: (Route) -> Unit,
    onOpenPlace: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    when (result) {
        is SearchResult.Artist -> {
            val route = Route.ArtistDetail(slug = result.slug, name = result.name)
            PicturedRow(
                artwork = result.artwork,
                onClick = { onNavigate(route) },
                modifier = modifier.testTag("artist-${result.slug}"),
                selected = route == opened,
            ) {
                RowLabel(title = result.name)
            }
        }

        is SearchResult.Venue -> {
            val route = Route.VenueDetail(slug = result.slug, name = result.name)
            PicturedRow(
                artwork = null,
                onClick = { onNavigate(route) },
                modifier = modifier.testTag("venue-${result.slug}"),
                initials = remember(result.name) { StatsEntity.computeInitials(result.name) },
                selected = route == opened,
            ) {
                RowLabel(title = result.name, detail = result.place)
            }
        }

        is SearchResult.Place -> {
            // It opens in a sheet, as it does from the places' own lists.
            ClickableListRow(
                onClick = { onOpenPlace(result.id) },
                modifier = modifier.testTag("place-${result.place.slug}"),
            ) {
                PlaceLabel(result.place)
            }
        }

        is SearchResult.Show -> {
            val show = result.show
            val route = Route.ShowDetail(id = show.id, title = show.headline)
            PicturedRow(
                artwork = remember(show) { show.headlinerArtworkTemplate() },
                onClick = { onNavigate(route) },
                modifier = modifier.testTag("show-${show.id}"),
                selected = route == opened,
            ) {
                // Results come best match first, not by month, so each says its whole date.
                RowLabel(
                    eyebrow = remember(show, locale) { show.venueDay?.fullDate(locale) },
                    title = show.headline,
                    detail = listOfNotNull(show.venue.name, show.venue.city).joinToString(", "),
                )
            }
        }

        is SearchResult.Video -> {
            VideoListRow(video = result.video, wideLayout = wideLayout, modifier = modifier)
        }

        is SearchResult.Post -> {
            val route = Route.PostDetail(slug = result.slug, title = result.title)
            ClickableListRow(
                onClick = { onNavigate(route) },
                modifier = modifier.testTag("post-${result.slug}"),
                selected = route == opened,
            ) {
                RowLabel(
                    eyebrow = remember(result.date, locale) { ApiDates.postedDate(result.date, locale) },
                    title = result.title,
                    detail = result.summary,
                )
            }
        }

        is SearchResult.Podcast -> {
            val route = Route.PodcastDetail(id = result.id, title = result.title)
            PodcastListRow(
                id = result.id,
                title = result.title,
                date = result.date,
                durationSeconds = result.durationSeconds,
                description = result.description,
                onClick = { onNavigate(route) },
                modifier = modifier,
                selected = route == opened,
            )
        }
    }
}

/**
 * A row with an artist's picture, or a venue's initials, before its words. At large text sizes the picture goes above
 * the words, which then have the row's width, as in the show lists.
 */
@Composable
private fun PicturedRow(
    artwork: ArtworkTemplate?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    initials: String? = null,
    selected: Boolean = false,
    words: @Composable () -> Unit,
) {
    ClickableListRow(onClick = onClick, modifier = modifier, selected = selected) {
        if (isLargeText()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ArtistAvatar(artwork = artwork, size = 64.dp, fallbackText = initials)
                words()
            }
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ArtistAvatar(artwork = artwork, size = 44.dp, fallbackText = initials)
                Box(modifier = Modifier.weight(1f)) { words() }
            }
        }
    }
}
