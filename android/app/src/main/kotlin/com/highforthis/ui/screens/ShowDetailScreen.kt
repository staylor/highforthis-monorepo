package com.highforthis.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Mic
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
import com.highforthis.api.ShowQuery
import com.highforthis.core.R
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.config.WebUrls
import com.highforthis.core.model.DateFormats
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.headline
import com.highforthis.core.model.heroArtworkTemplate
import com.highforthis.ui.Route
import com.highforthis.ui.components.ClickableListRow
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.DetailIntro
import com.highforthis.ui.components.DetailLinks
import com.highforthis.ui.components.HeroArtwork
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.NotFoundView
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.RowLabel
import com.highforthis.ui.components.WebsiteButton
import com.highforthis.ui.components.withoutBottom
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShowDetailScreen(
    client: HighForThisClient,
    showId: String,
    initialTitle: String,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val queryState =
        retain(client) {
            QueryState<String, ShowQuery.Data> { id, policy ->
                client.data(ShowQuery(id = id), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(showId, freshnessGeneration) {
        queryState.load(showId, generation = freshnessGeneration)
    }

    val show = snapshot.data?.show
    val title = show?.headline ?: initialTitle
    val showBarTitle by remember(show) {
        derivedStateOf { show == null || listState.firstVisibleItemIndex > 0 }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "show-detail-title",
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
            onRefresh = { scope.launch { queryState.load(showId, refresh = true) } },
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
                            onRetry = { scope.launch { queryState.load(showId, refresh = true) } },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    snapshot.data == null -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    snapshot.data != null && show == null -> {
                        NotFoundView(modifier = Modifier.align(Alignment.Center))
                    }

                    show != null -> {
                        val hero = remember(show) { show.heroArtworkTemplate() }
                        val eventUrl = remember(show.url) { WebUrls.parseWebUrl(show.url) }
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(bottom = bottomInset + if (snapshot.visibleError != null) 88.dp else 24.dp),
                        ) {
                            item(key = "header") {
                                DetailIntro(
                                    wideLayout = wideLayout,
                                    hero =
                                        hero?.let { artwork ->
                                            { heroMod -> HeroArtwork(artwork = artwork, modifier = heroMod) }
                                        },
                                    header = {
                                        DetailHeader(
                                            eyebrow =
                                                DateFormats.venueScheduleLabel(
                                                    show.schedule.localDate,
                                                    show.schedule.localTime,
                                                    locale,
                                                ),
                                            title = show.headline,
                                            links =
                                                eventUrl?.let { url ->
                                                    {
                                                        DetailLinks {
                                                            WebsiteButton(
                                                                label = stringResource(R.string.event_website),
                                                                url = url,
                                                                testTag = "event-website",
                                                            )
                                                        }
                                                    }
                                                },
                                        )
                                    },
                                    modifier = Modifier.padding(16.dp),
                                )
                            }

                            items(items = show.artists, key = { "artist-${it.id}" }) { artist ->
                                ClickableListRow(
                                    onClick = {
                                        onNavigate(Route.ArtistDetail(slug = artist.slug, name = artist.name))
                                    },
                                    modifier = Modifier.testTag("artist-${artist.slug}"),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.Mic,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(22.dp),
                                        )
                                        RowLabel(
                                            eyebrow = stringResource(R.string.artist),
                                            title = artist.name,
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                            }

                            item(key = "venue-${show.venue.id}") {
                                ClickableListRow(
                                    onClick = {
                                        onNavigate(
                                            Route.VenueDetail(slug = show.venue.slug, name = show.venue.name),
                                        )
                                    },
                                    modifier = Modifier.testTag("venue-${show.venue.slug}"),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Icon(
                                            imageVector = Icons.Default.LocationOn,
                                            contentDescription = null,
                                            tint = MaterialTheme.colorScheme.primary,
                                            modifier = Modifier.size(22.dp),
                                        )
                                        RowLabel(
                                            eyebrow = stringResource(R.string.venue),
                                            title = show.venue.name,
                                            modifier = Modifier.weight(1f),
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
                        onRetry = { scope.launch { queryState.load(showId, refresh = true) } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}
