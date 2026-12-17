package com.highforthis.tv.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SearchOff
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLocale
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.Button
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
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
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/** Search, as on the phone: a box, and as the viewer types, the first few of each kind of thing that matches. */
@Composable
fun TvSearchScreen(
    search: LiveSearch,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val box = rememberTextFieldState()
    val snapshot by search.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    // Another search starts at the top of its results, and coming back to this one at the place it was left.
    val listState = rememberSaveable(snapshot.text, saver = LazyListState.Saver) { LazyListState() }
    val focus = rememberTvScreenFocus()
    val boxFocus = remember { FocusRequester() }
    val retry: () -> Unit = {
        // Trying again takes the button away, and focus with it.
        boxFocus.requestFocus()
        scope.launch { search.reload(box.text.toString()) }
    }

    // Each letter cancels the search for the letters before it.
    LaunchedEffect(box, search, freshnessGeneration) {
        snapshotFlow { box.text.toString() }.collectLatest { search.type(it, generation = freshnessGeneration) }
    }

    Column(modifier = modifier.fillMaxSize()) {
        TvSearchBox(
            box = box,
            modifier = Modifier.padding(start = 48.dp, end = 48.dp, bottom = 8.dp).focusRequester(boxFocus),
        )

        // A TV's keyboard floats over the middle of the screen, and no inset says so: messages go above it.
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val matches = snapshot.matches
            val error = snapshot.error
            when {
                matches != null && matches.groups.isNotEmpty() -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus).focusRestorer(),
                        contentPadding = PaddingValues(start = 48.dp, end = 48.dp, bottom = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        tvSearchMatches(matches = matches, text = snapshot.text, focus = focus, onNavigate = onNavigate)
                    }
                }

                matches != null -> {
                    TvEmptyView(
                        icon = Icons.Default.SearchOff,
                        message = stringResource(R.string.search_nothing, snapshot.text),
                        modifier = Modifier.align(Alignment.TopCenter),
                    )
                }

                error != null -> {
                    TvLoadFailedView(error = error, onRetry = retry, modifier = Modifier.align(Alignment.TopCenter))
                }

                snapshot.isLoading -> {
                    TvLoadingView(modifier = Modifier.align(Alignment.TopCenter))
                }

                else -> {
                    TvEmptyView(
                        icon = Icons.Default.Search,
                        message = stringResource(R.string.search_hint),
                        modifier = Modifier.align(Alignment.TopCenter),
                    )
                }
            }
        }

        val error = snapshot.error
        if (snapshot.matches != null && error != null) {
            TvRetryBanner(error = error, onRetry = retry, modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp))
        }
    }
}

/**
 * The box to type in. Focus passes through it between the tabs and the results, so the keyboard, which covers much of
 * the screen, waits until the viewer selects the box.
 */
@Composable
private fun TvSearchBox(
    box: TextFieldState,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(R.string.search)
    val focusManager = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val shape = RoundedCornerShape(14.dp)
    var isFocused by remember { mutableStateOf(false) }
    var isTyping by remember { mutableStateOf(false) }

    AsTyped {
        BasicTextField(
            state = box,
            modifier =
                modifier
                    .fillMaxWidth()
                    .onFocusChanged {
                        isFocused = it.isFocused
                        if (!it.isFocused) isTyping = false
                    }.onPreviewKeyEvent { event ->
                        when {
                            event.type != KeyEventType.KeyDown -> {
                                false
                            }

                            // The field would first move its cursor to the end or the start of the words.
                            event.key == Key.DirectionDown -> {
                                focusManager.moveFocus(FocusDirection.Down)
                            }

                            event.key == Key.DirectionUp -> {
                                focusManager.moveFocus(FocusDirection.Up)
                            }

                            event.key == Key.DirectionCenter && !isTyping -> {
                                isTyping = true
                                true
                            }

                            else -> {
                                false
                            }
                        }
                    }.semantics { contentDescription = label }
                    .testTag("search-box"),
            textStyle = TextStyle(color = TvColors.OnSurface, fontSize = 20.sp),
            keyboardOptions =
                KeyboardOptions(
                    autoCorrectEnabled = false,
                    imeAction = ImeAction.Search,
                    showKeyboardOnFocus = isTyping,
                ),
            onKeyboardAction = { keyboard?.hide() },
            lineLimits = TextFieldLineLimits.SingleLine,
            cursorBrush = SolidColor(TvColors.Accent),
            decorator = { field ->
                Row(
                    modifier =
                        Modifier
                            .background(if (isFocused) TvColors.SurfaceFocused else TvColors.Surface, shape)
                            .border(2.dp, if (isFocused) TvColors.Accent else Color.Transparent, shape)
                            .padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Icon(imageVector = Icons.Default.Search, contentDescription = null, tint = TvColors.OnSurfaceVariant)
                    Box(modifier = Modifier.weight(1f)) {
                        if (box.text.isEmpty()) {
                            Text(text = label, fontSize = 20.sp, color = TvColors.OnSurfaceVariant, maxLines = 1)
                        }
                        field()
                    }
                }
            },
        )
    }
}

private fun LazyListScope.tvSearchMatches(
    matches: SearchMatches,
    text: String,
    focus: TvScreenFocus,
    onNavigate: (TvRoute) -> Unit,
) {
    if (matches.isFuzzy) {
        item(key = "closest") {
            Text(
                text = stringResource(R.string.search_closest, text),
                fontSize = 18.sp,
                color = TvColors.OnSurfaceVariant,
                modifier = Modifier.padding(top = 12.dp).testTag("search-closest"),
            )
        }
    }
    for (group in matches.groups) {
        item(key = "${group.kind}-heading") {
            TvSearchGroupHeading(group)
        }
        items(items = group.results, key = { "${group.kind}-${it.id}" }) { result ->
            val key = "${group.kind}-${result.id}"
            TvSearchResultRow(
                result = result,
                onNavigate = { route ->
                    focus.leaveFrom(key)
                    onNavigate(route)
                },
                modifier = Modifier.tvFocusRow(focus, key),
            )
        }
        if (group.hasMore) {
            val key = "${group.kind}-all"
            item(key = key) {
                Button(
                    onClick = {
                        focus.leaveFrom(key)
                        onNavigate(TvRoute.SearchResults(SearchFilter(text = text, kind = group.kind)))
                    },
                    modifier = Modifier.tvFocusRow(focus, key).testTag("search-all-${group.kind.name.lowercase()}"),
                ) {
                    Text(text = stringResource(R.string.view_all))
                }
            }
        }
    }
}

/** A kind's name, and how many there are of it. */
@Composable
private fun TvSearchGroupHeading(
    group: SearchGroup,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    Row(
        modifier = modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        TvSectionHeading(title = stringResource(group.kind.title), modifier = Modifier.weight(1f))
        Text(
            text = remember(group.count, locale) { LocaleFormats.integerFormat(locale).format(group.count) },
            fontSize = 18.sp,
            color = TvColors.OnSurfaceVariant,
            modifier = Modifier.padding(bottom = 10.dp),
        )
    }
}

/** Every result of one kind, a page at a time, under what was searched for. */
@Composable
fun TvSearchResultsScreen(
    client: HighForThisClient,
    filter: SearchFilter,
    freshnessGeneration: Int,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val feed = retain(client, filter) { Feeds.search(client, includeVideos = false) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val focus = rememberTvScreenFocus(start = "header")

    LaunchedEffect(filter, freshnessGeneration) {
        feed.load(filter, generation = freshnessGeneration)
    }

    Column(modifier = modifier.fillMaxSize()) {
        val error = snapshot.error
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when {
                !snapshot.hasLoaded && error != null -> {
                    TvLoadFailedView(
                        error = error,
                        onRetry = { scope.launch { feed.retry() } },
                        modifier = Modifier.align(Alignment.Center),
                        takesFocus = true,
                    )
                }

                !snapshot.hasLoaded -> {
                    TvLoadingView(modifier = Modifier.align(Alignment.Center))
                }

                else -> {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier.fillMaxSize().tvFocusList(focus).focusRestorer(),
                        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 20.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item(key = "header") {
                            TvFocusableReadingBlock(modifier = Modifier.tvFocusRow(focus, "header")) {
                                TvDetailHeader(eyebrow = stringResource(filter.kind.title), title = filter.text)
                            }
                        }
                        if (snapshot.items.isEmpty()) {
                            item(key = "empty") {
                                TvEmptyView(Icons.Default.SearchOff, stringResource(R.string.search_nothing, filter.text))
                            }
                        }
                        items(items = snapshot.items, key = { it.id }) { result ->
                            TvSearchResultRow(
                                result = result,
                                onNavigate = { route ->
                                    focus.leaveFrom(result.id)
                                    onNavigate(route)
                                },
                                modifier = Modifier.tvFocusRow(focus, result.id),
                            )
                        }
                        if (snapshot.hasNextPage) {
                            item(key = "load-more") {
                                TvLoadMorePlatter(
                                    snapshot = snapshot,
                                    focus = focus,
                                    onLoadMore = { scope.launch { focus.loadMore(feed) { it.id } } },
                                )
                            }
                        }
                    }
                }
            }
        }

        if (snapshot.hasLoaded && error != null && !snapshot.nextPageFailed) {
            TvRetryBanner(
                error = error,
                onRetry = { scope.launch { feed.retry() } },
                modifier = Modifier.padding(horizontal = 48.dp, vertical = 12.dp),
            )
        }
    }
}

/** One result, with the words that the phone's row has. */
@Composable
private fun TvSearchResultRow(
    result: SearchResult,
    onNavigate: (TvRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val locale = LocalLocale.current.platformLocale
    when (result) {
        is SearchResult.Artist -> {
            TvPicturedRow(
                title = result.name,
                artwork = result.artwork,
                onClick = { onNavigate(TvRoute.ArtistDetail(slug = result.slug, name = result.name)) },
                modifier = modifier.testTag("artist-${result.slug}"),
            )
        }

        is SearchResult.Venue -> {
            TvPicturedRow(
                title = result.name,
                artwork = null,
                onClick = { onNavigate(TvRoute.VenueDetail(slug = result.slug, name = result.name)) },
                modifier = modifier.testTag("venue-${result.slug}"),
                initials = remember(result.name) { StatsEntity.computeInitials(result.name) },
                detail = result.place,
            )
        }

        is SearchResult.Show -> {
            val show = result.show
            TvPicturedRow(
                title = show.headline,
                artwork = remember(show) { show.headlinerArtworkTemplate() },
                onClick = { onNavigate(TvRoute.ShowDetail(id = show.id, title = show.headline)) },
                modifier = modifier.testTag("show-${show.id}"),
                // Results come best match first, not by month, so each says its whole date.
                eyebrow = remember(show, locale) { show.venueDay?.fullDate(locale) },
                detail = listOfNotNull(show.venue.name, show.venue.city).joinToString(", "),
            )
        }

        is SearchResult.Post -> {
            TvPlatter(
                onClick = { onNavigate(TvRoute.PostDetail(slug = result.slug, title = result.title)) },
                modifier = modifier.testTag("post-${result.slug}"),
            ) {
                TvRowWords(
                    title = result.title,
                    eyebrow = remember(result.date, locale) { ApiDates.postedDate(result.date, locale) },
                    detail = result.summary,
                )
            }
        }

        is SearchResult.Podcast -> {
            TvPodcastRow(
                id = result.id,
                title = result.title,
                date = result.date,
                durationSeconds = result.durationSeconds,
                description = result.description,
                onClick = { onNavigate(TvRoute.PodcastDetail(id = result.id, title = result.title)) },
                modifier = modifier,
            )
        }

        // The TV's search leaves videos out.
        is SearchResult.Video -> {}
    }
}

/** A row with an artist's picture, or a venue's initials, before its words. */
@Composable
private fun TvPicturedRow(
    title: String,
    artwork: ArtworkTemplate?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    initials: String? = null,
    eyebrow: String? = null,
    detail: String? = null,
) {
    TvPlatter(onClick = onClick, modifier = modifier) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            TvArtistAvatar(artwork = artwork, size = 54.dp, fallbackText = initials)
            TvRowWords(title = title, modifier = Modifier.weight(1f), eyebrow = eyebrow, detail = detail)
        }
    }
}
