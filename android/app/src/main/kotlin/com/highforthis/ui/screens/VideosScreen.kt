package com.highforthis.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.OndemandVideo
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import com.highforthis.R
import com.highforthis.api.fragment.Video_video
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.VideoFeed
import com.highforthis.core.api.VideoFilter
import com.highforthis.core.model.Videos
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.EmptyStateView
import com.highforthis.ui.components.ExternalLinks
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadMoreRow
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.PictureRow
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.YearFilterButton
import com.highforthis.ui.theme.HighForThisColors
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VideosScreen(
    client: HighForThisClient,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    modifier: Modifier = Modifier,
    retainedFeed: VideoFeed? = null,
) {
    var selectedYear by rememberSaveable { mutableStateOf<Int?>(null) }
    val activeFilter = remember(selectedYear) { VideoFilter(year = selectedYear) }
    val feed = retainedFeed ?: remember(client) { Feeds.videos(client) }
    val snapshot by feed.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val context = LocalContext.current

    var lastGeneration by remember { mutableIntStateOf(freshnessGeneration) }
    LaunchedEffect(activeFilter, freshnessGeneration) {
        val forceRefresh = freshnessGeneration != lastGeneration
        lastGeneration = freshnessGeneration
        feed.load(activeFilter, refresh = forceRefresh)
    }

    Scaffold(
        modifier = modifier,
        topBar = {
            TopAppBar(
                title = { Text(text = stringResource(R.string.videos)) },
                actions = {
                    if (snapshot.years.isNotEmpty() || selectedYear != null) {
                        YearFilterButton(
                            years = snapshot.years,
                            selectedYear = selectedYear,
                            includeAllYears = true,
                            onSelectYear = { selectedYear = it },
                        )
                    }
                },
            )
        },
    ) { innerPadding ->
        val isRefreshing = snapshot.isLoading && snapshot.hasLoaded && !snapshot.isLoadingMore
        PullToRefreshBox(
            isRefreshing = isRefreshing,
            onRefresh = { scope.launch { feed.load(activeFilter, refresh = true) } },
            modifier =
                Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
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
                        val opensYouTube = stringResource(R.string.opens_youtube)
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = if (snapshot.error != null) 88.dp else 24.dp),
                        ) {
                            if (snapshot.items.isEmpty()) {
                                item(key = "empty") {
                                    EmptyStateView(
                                        icon = Icons.Default.OndemandVideo,
                                        message = stringResource(R.string.no_videos),
                                        modifier = Modifier.padding(top = 48.dp),
                                    )
                                }
                            } else {
                                items(items = snapshot.items, key = { it.id }) { video ->
                                    val watchUrl = remember(video.dataId) { Videos.youtubeWatchUrl(video.dataId) }
                                    ClickableListRow(
                                        onClick = {
                                            if (watchUrl != null) {
                                                ExternalLinks.openWebUrl(context, watchUrl)
                                            }
                                        },
                                        modifier =
                                            Modifier
                                                .testTag("video-${video.id}")
                                                .semantics { stateDescription = opensYouTube },
                                    ) {
                                        PictureRow(
                                            wideLayout = wideLayout,
                                            phoneImageWidth = 120.dp,
                                            regularImageWidth = 160.dp,
                                            image = { imageMod ->
                                                VideoThumbnailCard(
                                                    video = video,
                                                    showPlayBadge = true,
                                                    modifier = imageMod,
                                                )
                                            },
                                            content = {
                                                RowLabel(title = video.title)
                                            },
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
                        modifier = Modifier.align(Alignment.BottomCenter),
                    )
                }
            }
        }
    }
}

@Composable
fun VideoThumbnailCard(
    video: Video_video,
    showPlayBadge: Boolean,
    modifier: Modifier = Modifier,
) {
    val thumbUrl = remember(video) { Videos.bestThumbnailUrl(video) }
    Box(
        modifier =
            modifier
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(10.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center,
    ) {
        if (thumbUrl != null) {
            AsyncImage(
                model = thumbUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        }
        if (showPlayBadge) {
            Surface(
                shape = CircleShape,
                color = HighForThisColors.VideoPlayBadge,
                modifier = Modifier.size(38.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
        }
    }
}
