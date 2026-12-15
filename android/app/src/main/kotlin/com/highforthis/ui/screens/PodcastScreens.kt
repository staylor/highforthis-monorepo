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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.api.PodcastQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PodcastFeed
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.PodcastEpisode
import com.highforthis.core.model.QueryState
import com.highforthis.core.playback.PodcastPlayer
import com.highforthis.ui.Route
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.EmptyStateView
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadMoreRow
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.NotFoundView
import com.highforthis.ui.components.PlaybackControls
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.SettingsMenu
import com.highforthis.ui.components.withoutBottom
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PodcastsScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
    retainedFeed: PodcastFeed? = null,
    selectedPodcastId: String? = null,
) {
    val feed = retainedFeed ?: retain(client) { Feeds.podcasts(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(freshnessGeneration) {
        feed.load(Unfiltered, generation = freshnessGeneration)
    }

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = { Text(text = stringResource(R.string.podcast_episodes)) },
                actions = { SettingsMenu() },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        val isRefreshing = snapshot.isLoading && snapshot.hasLoaded && !snapshot.isLoadingMore
        PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = { scope.launch { feed.load(Unfiltered, refresh = true) } },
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
                            if (snapshot.items.isEmpty()) {
                                item(key = "empty") {
                                    EmptyStateView(
                                        icon = Icons.Default.Podcasts,
                                        message = stringResource(R.string.no_podcast_episodes),
                                        modifier = Modifier.padding(top = 48.dp),
                                    )
                                }
                            } else {
                                items(items = snapshot.items, key = { it.id }) { podcast ->
                                    val date = remember(podcast.date, locale) { ApiDates.postedDate(podcast.date, locale) }
                                    val length =
                                        remember(podcast.audio?.duration, locale) {
                                            PodcastEpisode.formatDuration(podcast.audio?.duration, wide = false, locale = locale)
                                        }
                                    val eyebrow =
                                        when {
                                            date != null && length != null -> stringResource(R.string.date_and_duration, date, length)
                                            date != null -> date
                                            else -> length
                                        }
                                    val preview =
                                        remember(podcast.description) {
                                            PodcastEpisode.preview(podcast.description)
                                        }
                                    ClickableListRow(
                                        onClick = {
                                            onNavigate(Route.PodcastDetail(id = podcast.id, title = podcast.title))
                                        },
                                        modifier = Modifier.testTag("podcast-${podcast.id}"),
                                        selected = podcast.id == selectedPodcastId,
                                    ) {
                                        RowLabel(
                                            eyebrow = eyebrow,
                                            title = podcast.title,
                                            detail = preview,
                                            detailMaxLines = 2,
                                        )
                                    }
                                }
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PodcastDetailScreen(
    client: HighForThisClient,
    player: PodcastPlayer,
    podcastId: String,
    initialTitle: String,
    freshnessGeneration: Int,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val queryState =
        retain(client) {
            QueryState<String, PodcastQuery.Data> { id, policy ->
                client.data(PodcastQuery(id = id), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val scrollState = rememberScrollState()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(podcastId, freshnessGeneration) {
        queryState.load(podcastId, generation = freshnessGeneration)
    }

    val podcast = snapshot.data?.podcast
    val title = podcast?.title ?: initialTitle
    val showBarTitle by remember(podcast) {
        derivedStateOf { podcast == null || scrollState.value > 180 }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "podcast-detail-title",
    )

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = title,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.graphicsLayer { alpha = barTitleAlpha },
                    )
                },
                navigationIcon = {
                    if (onBack != null) {
                        IconButton(onClick = onBack, modifier = Modifier.testTag("back-button")) {
                            Icon(
                                imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                                contentDescription = stringResource(R.string.navigate_back),
                            )
                        }
                    }
                },
            )
        },
    ) { innerPadding ->
        val bottomInset = innerPadding.calculateBottomPadding()
        PullToRefreshBox(
            isRefreshing = snapshot.isLoading && snapshot.data != null,
            onRefresh = { scope.launch { queryState.load(podcastId, refresh = true) } },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding.withoutBottom()),
        ) {
            Box(modifier = Modifier.fillMaxSize()) {
                when {
                    snapshot.data == null && snapshot.visibleError != null -> {
                        LoadFailedView(
                            error = snapshot.visibleError!!,
                            onRetry = { scope.launch { queryState.load(podcastId, refresh = true) } },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    snapshot.data == null -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    snapshot.data != null && podcast == null -> {
                        NotFoundView(modifier = Modifier.align(Alignment.Center))
                    }

                    podcast != null -> {
                        val date = remember(podcast.date, locale) { ApiDates.postedDay(podcast.date, locale) }
                        val length =
                            remember(podcast.audio?.duration, locale) {
                                PodcastEpisode.formatDuration(podcast.audio?.duration, wide = true, locale = locale)
                            }
                        val eyebrow =
                            when {
                                date != null && length != null -> stringResource(R.string.date_and_duration, date, length)
                                date != null -> date
                                length != null -> length
                                else -> stringResource(R.string.podcast)
                            }
                        val playable = remember(podcast) { PodcastEpisode.playable(podcast) }

                        Box(
                            modifier =
                                Modifier
                                    .fillMaxSize()
                                    .verticalScroll(scrollState)
                                    .padding(horizontal = 16.dp, vertical = 16.dp)
                                    .padding(bottom = bottomInset + if (snapshot.visibleError != null) 72.dp else 16.dp),
                            contentAlignment = Alignment.TopCenter,
                        ) {
                            Column(
                                modifier =
                                    Modifier
                                        .widthIn(max = 640.dp)
                                        .fillMaxWidth(),
                                verticalArrangement = Arrangement.spacedBy(20.dp),
                            ) {
                                DetailHeader(
                                    eyebrow = eyebrow,
                                    title = podcast.title,
                                )

                                if (playable != null) {
                                    PlaybackControls(
                                        episode = playable,
                                        player = player,
                                    )
                                } else {
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(
                                            imageVector = Icons.AutoMirrored.Filled.VolumeOff,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(20.dp),
                                        )
                                        Text(
                                            text = stringResource(R.string.audio_unavailable),
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }

                                if (podcast.description.isNotBlank()) {
                                    SelectionContainer {
                                        Text(
                                            text = podcast.description,
                                            style = MaterialTheme.typography.bodyLarge,
                                            color = MaterialTheme.colorScheme.onSurface,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                if (snapshot.data != null && snapshot.visibleError != null) {
                    RetryBanner(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(podcastId, refresh = true) } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}
