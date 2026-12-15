package com.highforthis.ui.screens

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.api.ArtistQuery
import com.highforthis.core.R
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.config.WebUrls
import com.highforthis.core.model.ArtworkTemplate
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.headline
import com.highforthis.ui.Route
import com.highforthis.ui.components.DetailHeader
import com.highforthis.ui.components.DetailIntro
import com.highforthis.ui.components.DetailLinks
import com.highforthis.ui.components.HeroArtwork
import com.highforthis.ui.components.LoadFailedView
import com.highforthis.ui.components.LoadingStateView
import com.highforthis.ui.components.NotFoundView
import com.highforthis.ui.components.RetryBanner
import com.highforthis.ui.components.WebsiteButton
import com.highforthis.ui.components.withoutBottom
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArtistDetailScreen(
    client: HighForThisClient,
    slug: String,
    initialName: String,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
    onBack: (() -> Unit)?,
    modifier: Modifier = Modifier,
) {
    val queryState =
        retain(client) {
            QueryState<String, ArtistQuery.Data> { artistSlug, policy ->
                client.data(ArtistQuery(slug = artistSlug), cachePolicy = policy)
            }
        }
    val snapshot by queryState.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val locale = LocalLocale.current.platformLocale

    LaunchedEffect(slug, freshnessGeneration) {
        queryState.load(slug, generation = freshnessGeneration)
    }

    val artist = snapshot.data?.artist
    val title = artist?.name ?: initialName
    val showBarTitle by remember(artist) {
        derivedStateOf { artist == null || listState.firstVisibleItemIndex > 0 }
    }
    val barTitleAlpha by animateFloatAsState(
        targetValue = if (showBarTitle) 1f else 0f,
        label = "artist-detail-title",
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
            onRefresh = { scope.launch { queryState.load(slug, refresh = true) } },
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
                            onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                            modifier = Modifier.align(Alignment.Center),
                        )
                    }

                    snapshot.data == null -> {
                        LoadingStateView(modifier = Modifier.align(Alignment.Center))
                    }

                    snapshot.data != null && artist == null -> {
                        NotFoundView(modifier = Modifier.align(Alignment.Center))
                    }

                    artist != null -> {
                        val hero =
                            remember(artist) {
                                ArtworkTemplate.from(artist.appleMusic?.artwork?.artwork_artwork)
                            }
                        val websiteUrl = remember(artist.website) { WebUrls.parseWebUrl(artist.website) }
                        val appleMusicUrl =
                            remember(artist.appleMusic?.url) {
                                WebUrls.parseWebUrl(artist.appleMusic?.url)
                            }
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
                                            eyebrow = stringResource(R.string.artist),
                                            title = artist.name,
                                            links =
                                                if (websiteUrl != null || appleMusicUrl != null) {
                                                    {
                                                        DetailLinks {
                                                            if (websiteUrl != null) {
                                                                WebsiteButton(
                                                                    label = stringResource(R.string.artist_website),
                                                                    url = websiteUrl,
                                                                )
                                                            }
                                                            if (appleMusicUrl != null) {
                                                                WebsiteButton(
                                                                    label = stringResource(R.string.listen_on_apple_music),
                                                                    url = appleMusicUrl,
                                                                )
                                                            }
                                                        }
                                                    }
                                                } else {
                                                    null
                                                },
                                        )
                                    },
                                    modifier = Modifier.padding(16.dp),
                                )
                            }

                            datedShowsSection(
                                sectionTitle = upcomingTitle,
                                sectionNote = null,
                                shows = upcomingShows,
                                hasNextPage = upcomingHasMore,
                                filter = ShowFilter(kind = ShowKind.UPCOMING, artist = slug),
                                viewAllTag = "view-all-upcoming",
                                onShowClick = { show ->
                                    onNavigate(Route.ShowDetail(id = show.id, title = show.headline))
                                },
                                onViewAllClick = {
                                    onNavigate(
                                        Route.ShowsFiltered(
                                            filter = ShowFilter(kind = ShowKind.UPCOMING, artist = slug),
                                            headerName = artist.name,
                                        ),
                                    )
                                },
                                keyPrefix = "artist-upcoming",
                                locale = locale,
                            )

                            datedShowsSection(
                                sectionTitle = attendedTitle,
                                sectionNote = attendedNote,
                                shows = attendedShows,
                                hasNextPage = attendedHasMore,
                                filter = ShowFilter(kind = ShowKind.HISTORY, artist = slug),
                                viewAllTag = "view-all-history",
                                onShowClick = { show ->
                                    onNavigate(Route.ShowDetail(id = show.id, title = show.headline))
                                },
                                onViewAllClick = {
                                    onNavigate(
                                        Route.ShowsFiltered(
                                            filter = ShowFilter(kind = ShowKind.HISTORY, artist = slug),
                                            headerName = artist.name,
                                        ),
                                    )
                                },
                                keyPrefix = "artist-attended",
                                locale = locale,
                            )
                        }
                    }
                }

                if (snapshot.data != null && snapshot.visibleError != null) {
                    RetryBanner(
                        error = snapshot.visibleError!!,
                        onRetry = { scope.launch { queryState.load(slug, refresh = true) } },
                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = bottomInset),
                    )
                }
            }
        }
    }
}
