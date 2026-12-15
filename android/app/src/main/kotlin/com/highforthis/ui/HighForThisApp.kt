package com.highforthis.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.OndemandVideo
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarDefaults
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailDefaults
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.retain.RetainedValuesStoreRegistry
import androidx.compose.runtime.retain.retain
import androidx.compose.runtime.retain.retainRetainedValuesStoreRegistry
import androidx.compose.runtime.saveable.SaveableStateHolder
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PodcastFeed
import com.highforthis.core.api.PostFeed
import com.highforthis.core.api.ShowFeed
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.api.VideoFeed
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.model.WebDeepLinkDestination
import com.highforthis.core.playback.PodcastPlayer
import com.highforthis.ui.components.MiniPlayerBar
import com.highforthis.ui.components.NowPlayingSheet
import com.highforthis.ui.screens.ArtistDetailScreen
import com.highforthis.ui.screens.PodcastDetailScreen
import com.highforthis.ui.screens.PodcastsScreen
import com.highforthis.ui.screens.PostDetailScreen
import com.highforthis.ui.screens.PostsScreen
import com.highforthis.ui.screens.ShowDetailScreen
import com.highforthis.ui.screens.ShowsScreen
import com.highforthis.ui.screens.StatsScreen
import com.highforthis.ui.screens.VenueDetailScreen
import com.highforthis.ui.screens.VideosScreen

/**
 * What the tabs' first screens have loaded. Activities come and go as the phone turns or the language
 * changes, and the lists outlive them, with every page the reader asked for.
 */
private class TabRootStates(
    client: HighForThisClient,
) {
    val upcomingShows: ShowFeed = Feeds.shows(client)
    val historyShows: ShowFeed = Feeds.shows(client)
    val podcasts: PodcastFeed = Feeds.podcasts(client)
    val videos: VideoFeed = Feeds.videos(client)
    val posts: PostFeed = Feeds.posts(client)
    val stats: QueryState<Int, ShowStatsQuery.Data> =
        QueryState { leaders, policy ->
            client.data(ShowStatsQuery(leaders = leaders), cachePolicy = policy)
        }
}

/**
 * What the tabs' lists are narrowed to, and whom the stats rank. It's kept here rather than in the
 * screens because a link can change it while one of them is showing.
 */
private class TabSelections(
    historyYear: Int? = null,
    videoYear: Int? = null,
    statsSubject: StatsSubject = StatsSubject.ARTISTS,
) {
    var historyYear by mutableStateOf(historyYear)
    var videoYear by mutableStateOf(videoYear)
    var statsSubject by mutableStateOf(statsSubject)

    companion object {
        val Saver =
            listSaver<TabSelections, Any?>(
                save = { listOf(it.historyYear, it.videoYear, it.statsSubject.name) },
                restore = { (historyYear, videoYear, subject) ->
                    TabSelections(
                        historyYear = historyYear as Int?,
                        videoYear = videoYear as Int?,
                        statsSubject = StatsSubject.valueOf(subject as String),
                    )
                },
            )
    }
}

private fun routeStateKey(
    tab: TopTab,
    index: Int,
    route: Route,
): String = "route:${tab.name}:$index:$route"

private fun rootStateKey(tab: TopTab): String = "root:${tab.name}"

/**
 * What each screen in the back stacks keeps while another covers it: its place, which is saved, and
 * what it has loaded, which is only retained. Popping the screen forgets both.
 */
private class RouteStates(
    val saved: SaveableStateHolder,
    val retained: RetainedValuesStoreRegistry,
) {
    @Composable
    fun Provider(
        key: String,
        content: @Composable () -> Unit,
    ) {
        saved.SaveableStateProvider(key) {
            retained.LocalRetainedValuesStoreProvider(key, content)
        }
    }

    fun forget(key: String) {
        saved.removeState(key)
        retained.clearChild(key)
    }
}

@Composable
private fun rememberRouteStates(): RouteStates {
    val saved = rememberSaveableStateHolder()
    val retained = retainRetainedValuesStoreRegistry()
    return remember(saved, retained) { RouteStates(saved, retained) }
}

data class DeepLinkRequest(
    val id: Long,
    val destination: WebDeepLinkDestination,
)

private val bottomTabs = TopTab.entries - TopTab.STATS

@Composable
internal fun AppNavigationRail(
    selectedTab: TopTab,
    onSelectTab: (TopTab) -> Unit,
    modifier: Modifier = Modifier,
) {
    NavigationRail(modifier = modifier.fillMaxHeight()) {
        Column(
            modifier = Modifier.verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            for (tab in TopTab.entries) {
                NavigationRailItem(
                    selected = selectedTab == tab,
                    onClick = { onSelectTab(tab) },
                    icon = { Icon(tab.icon(), contentDescription = null) },
                    label = { Text(stringResource(tab.labelRes())) },
                    modifier = Modifier.testTag("tab-${tab.name.lowercase()}"),
                )
            }
        }
    }
}

@Composable
fun HighForThisRoot(
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
    deepLink: DeepLinkRequest? = null,
    onDeepLinkHandled: (Long) -> Unit = {},
) {
    var selectedTab by rememberSaveable { mutableStateOf(TopTab.SHOWS) }
    var showNowPlaying by rememberSaveable { mutableStateOf(false) }
    var handledDeepLinkId by rememberSaveable { mutableLongStateOf(0L) }
    val routeStates = rememberRouteStates()
    val tabRootStates = retain(client) { TabRootStates(client) }
    val selections = rememberSaveable(saver = TabSelections.Saver) { TabSelections() }

    val backStacks =
        rememberSaveable(saver = backStacksSaver()) {
            mapOf<TopTab, SnapshotStateList<Route>>(
                TopTab.SHOWS to mutableStateListOf(),
                TopTab.PODCAST to mutableStateListOf(),
                TopTab.VIDEOS to mutableStateListOf(),
                TopTab.POSTS to mutableStateListOf(),
                TopTab.HISTORY to mutableStateListOf(),
                TopTab.STATS to mutableStateListOf(),
            )
        }

    val episode = player.episodeChanges.collectAsStateWithLifecycle(initialValue = player.currentEpisode).value
    LaunchedEffect(episode) {
        if (episode == null) {
            showNowPlaying = false
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val wideLayout = maxWidth >= 600.dp

        // Narrowing a window while on the Stats tab moves selection to History, matching Apple.
        LaunchedEffect(wideLayout) {
            if (!wideLayout && selectedTab == TopTab.STATS) {
                selectedTab = TopTab.HISTORY
            }
        }

        LaunchedEffect(deepLink?.id, wideLayout) {
            val request = deepLink ?: return@LaunchedEffect
            if (request.id == handledDeepLinkId) return@LaunchedEffect
            handledDeepLinkId = request.id

            fun openOnTab(
                tab: TopTab,
                route: Route? = null,
            ) {
                val stack = backStacks.getValue(tab)
                for (i in stack.indices.reversed()) {
                    routeStates.forget(routeStateKey(tab, i, stack[i]))
                }
                stack.clear()
                if (route != null) {
                    stack.add(route)
                }
                selectedTab = tab
                showNowPlaying = false
            }

            when (val destination = request.destination) {
                WebDeepLinkDestination.Shows -> {
                    openOnTab(TopTab.SHOWS)
                }

                is WebDeepLinkDestination.ShowDetail -> {
                    openOnTab(TopTab.SHOWS, Route.ShowDetail(id = destination.id, title = ""))
                }

                is WebDeepLinkDestination.ArtistDetail -> {
                    openOnTab(TopTab.SHOWS, Route.ArtistDetail(slug = destination.slug, name = ""))
                }

                is WebDeepLinkDestination.VenueDetail -> {
                    openOnTab(TopTab.SHOWS, Route.VenueDetail(slug = destination.slug, name = ""))
                }

                is WebDeepLinkDestination.History -> {
                    selections.historyYear = destination.year
                    openOnTab(TopTab.HISTORY)
                }

                is WebDeepLinkDestination.Stats -> {
                    selections.statsSubject = destination.subject
                    if (wideLayout) {
                        openOnTab(TopTab.STATS)
                    } else {
                        openOnTab(TopTab.HISTORY, Route.Stats)
                    }
                }

                WebDeepLinkDestination.Posts -> {
                    openOnTab(TopTab.POSTS)
                }

                is WebDeepLinkDestination.PostDetail -> {
                    openOnTab(TopTab.POSTS, Route.PostDetail(slug = destination.slug, title = ""))
                }

                WebDeepLinkDestination.Podcast -> {
                    openOnTab(TopTab.PODCAST)
                }

                is WebDeepLinkDestination.PodcastDetail -> {
                    openOnTab(TopTab.PODCAST, Route.PodcastDetail(id = destination.id, title = ""))
                }

                is WebDeepLinkDestination.Videos -> {
                    selections.videoYear = destination.year
                    openOnTab(TopTab.VIDEOS)
                }
            }
            onDeepLinkHandled(request.id)
        }

        val currentStack = backStacks.getValue(selectedTab)
        val popCurrent: () -> Unit = {
            if (currentStack.isNotEmpty()) {
                val lastIdx = currentStack.lastIndex
                val removed = currentStack.removeAt(lastIdx)
                routeStates.forget(routeStateKey(selectedTab, lastIdx, removed))
            }
        }
        BackHandler(enabled = currentStack.isNotEmpty(), onBack = popCurrent)

        val onSelectTab: (TopTab) -> Unit = { tab ->
            if (tab == selectedTab) {
                val stack = backStacks.getValue(tab)
                for (i in stack.indices.reversed()) {
                    routeStates.forget(routeStateKey(tab, i, stack[i]))
                }
                stack.clear()
            } else {
                selectedTab = tab
            }
        }

        Surface(modifier = Modifier.fillMaxSize()) {
            if (wideLayout) {
                Row(modifier = Modifier.fillMaxSize()) {
                    AppNavigationRail(selectedTab, onSelectTab)
                    // Only the start edge is behind the rail. The screen still meets both system bars.
                    Column(
                        modifier =
                            Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .consumeWindowInsets(NavigationRailDefaults.windowInsets.only(WindowInsetsSides.Start)),
                    ) {
                        Box(
                            modifier =
                                Modifier
                                    .weight(1f)
                                    .fillMaxWidth()
                                    .then(
                                        if (episode != null) {
                                            Modifier.consumeWindowInsets(
                                                WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom),
                                            )
                                        } else {
                                            Modifier
                                        },
                                    ),
                        ) {
                            TabContentHost(
                                tab = selectedTab,
                                stack = currentStack,
                                routeStates = routeStates,
                                tabRootStates = tabRootStates,
                                selections = selections,
                                client = client,
                                player = player,
                                freshnessGeneration = freshnessGeneration,
                                wideLayout = true,
                                onPop = popCurrent,
                            )
                        }
                        MiniPlayerBar(
                            player = player,
                            onOpenNowPlaying = { showNowPlaying = true },
                            modifier =
                                Modifier.windowInsetsPadding(
                                    WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.End),
                                ),
                        )
                    }
                }
            } else {
                Column(modifier = Modifier.fillMaxSize()) {
                    Box(
                        modifier =
                            Modifier
                                .weight(1f)
                                .fillMaxWidth()
                                .consumeWindowInsets(NavigationBarDefaults.windowInsets.only(WindowInsetsSides.Bottom)),
                    ) {
                        TabContentHost(
                            tab = selectedTab,
                            stack = currentStack,
                            routeStates = routeStates,
                            tabRootStates = tabRootStates,
                            selections = selections,
                            client = client,
                            player = player,
                            freshnessGeneration = freshnessGeneration,
                            wideLayout = false,
                            onPop = popCurrent,
                        )
                    }
                    MiniPlayerBar(
                        player = player,
                        onOpenNowPlaying = { showNowPlaying = true },
                        modifier = Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal)),
                    )
                    NavigationBar(modifier = Modifier.testTag("bottom-nav")) {
                        for (tab in bottomTabs) {
                            NavigationBarItem(
                                selected = selectedTab == tab,
                                onClick = { onSelectTab(tab) },
                                icon = { Icon(tab.icon(), contentDescription = null) },
                                label = { Text(stringResource(tab.labelRes()), maxLines = 1) },
                                modifier = Modifier.testTag("tab-${tab.name.lowercase()}"),
                            )
                        }
                    }
                }
            }
        }

        if (showNowPlaying && episode != null) {
            NowPlayingSheet(
                episode = episode,
                player = player,
                onDismiss = { showNowPlaying = false },
            )
        }
    }
}

@Composable
private fun TabContentHost(
    tab: TopTab,
    stack: SnapshotStateList<Route>,
    routeStates: RouteStates,
    tabRootStates: TabRootStates,
    selections: TabSelections,
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onPop: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val push: (Route) -> Unit = { route ->
        // The History tab's button opens the stats on the artists, whatever they last showed.
        if (route == Route.Stats) selections.statsSubject = StatsSubject.ARTISTS
        stack.add(route)
    }

    val topIndex = stack.lastIndex
    val topRoute = stack.lastOrNull()
    if (topRoute != null) {
        val stateKey = routeStateKey(tab, topIndex, topRoute)
        key(stateKey) {
            routeStates.Provider(stateKey) {
                when (topRoute) {
                    is Route.ShowDetail -> {
                        ShowDetailScreen(
                            client = client,
                            showId = topRoute.id,
                            initialTitle = topRoute.title,
                            freshnessGeneration = freshnessGeneration,
                            wideLayout = wideLayout,
                            onNavigate = push,
                            onBack = onPop,
                            modifier = modifier,
                        )
                    }

                    is Route.ShowsFiltered -> {
                        var year by rememberSaveable { mutableStateOf(topRoute.filter.year) }
                        ShowsScreen(
                            client = client,
                            filter = topRoute.filter.copy(year = year),
                            onSelectYear = { year = it },
                            freshnessGeneration = freshnessGeneration,
                            statsHasOwnTab = wideLayout,
                            onNavigate = push,
                            modifier = modifier,
                            headerName = topRoute.headerName,
                            onBack = onPop,
                        )
                    }

                    is Route.ArtistDetail -> {
                        ArtistDetailScreen(
                            client = client,
                            slug = topRoute.slug,
                            initialName = topRoute.name,
                            freshnessGeneration = freshnessGeneration,
                            wideLayout = wideLayout,
                            onNavigate = push,
                            onBack = onPop,
                            modifier = modifier,
                        )
                    }

                    is Route.VenueDetail -> {
                        VenueDetailScreen(
                            client = client,
                            slug = topRoute.slug,
                            initialName = topRoute.name,
                            freshnessGeneration = freshnessGeneration,
                            wideLayout = wideLayout,
                            onNavigate = push,
                            onBack = onPop,
                            modifier = modifier,
                        )
                    }

                    is Route.PodcastDetail -> {
                        PodcastDetailScreen(
                            client = client,
                            player = player,
                            podcastId = topRoute.id,
                            initialTitle = topRoute.title,
                            freshnessGeneration = freshnessGeneration,
                            onBack = onPop,
                            modifier = modifier,
                        )
                    }

                    is Route.PostDetail -> {
                        PostDetailScreen(
                            client = client,
                            slug = topRoute.slug,
                            initialTitle = topRoute.title,
                            freshnessGeneration = freshnessGeneration,
                            onBack = onPop,
                            modifier = modifier,
                        )
                    }

                    Route.Stats -> {
                        StatsScreen(
                            client = client,
                            freshnessGeneration = freshnessGeneration,
                            subject = selections.statsSubject,
                            onSelectSubject = { selections.statsSubject = it },
                            onNavigate = push,
                            modifier = modifier,
                            retainedQueryState = tabRootStates.stats,
                            onBack = onPop,
                        )
                    }
                }
            }
        }
        return
    }

    val rootKey = rootStateKey(tab)
    key(rootKey) {
        routeStates.Provider(rootKey) {
            when (tab) {
                TopTab.SHOWS -> {
                    ShowsScreen(
                        client = client,
                        filter = ShowFilter(kind = ShowKind.UPCOMING),
                        onSelectYear = {},
                        freshnessGeneration = freshnessGeneration,
                        statsHasOwnTab = wideLayout,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.upcomingShows,
                    )
                }

                TopTab.PODCAST -> {
                    PodcastsScreen(
                        client = client,
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.podcasts,
                    )
                }

                TopTab.VIDEOS -> {
                    VideosScreen(
                        client = client,
                        selectedYear = selections.videoYear,
                        onSelectYear = { selections.videoYear = it },
                        freshnessGeneration = freshnessGeneration,
                        wideLayout = wideLayout,
                        modifier = modifier,
                        retainedFeed = tabRootStates.videos,
                    )
                }

                TopTab.POSTS -> {
                    PostsScreen(
                        client = client,
                        freshnessGeneration = freshnessGeneration,
                        wideLayout = wideLayout,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.posts,
                    )
                }

                TopTab.HISTORY -> {
                    ShowsScreen(
                        client = client,
                        filter = ShowFilter(kind = ShowKind.HISTORY, year = selections.historyYear),
                        onSelectYear = { selections.historyYear = it },
                        freshnessGeneration = freshnessGeneration,
                        statsHasOwnTab = wideLayout,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.historyShows,
                    )
                }

                TopTab.STATS -> {
                    StatsScreen(
                        client = client,
                        freshnessGeneration = freshnessGeneration,
                        subject = selections.statsSubject,
                        onSelectSubject = { selections.statsSubject = it },
                        onNavigate = push,
                        modifier = modifier,
                        retainedQueryState = tabRootStates.stats,
                    )
                }
            }
        }
    }
}

private fun TopTab.labelRes(): Int =
    when (this) {
        TopTab.SHOWS -> R.string.shows
        TopTab.PODCAST -> R.string.podcast
        TopTab.VIDEOS -> R.string.videos
        TopTab.POSTS -> R.string.posts
        TopTab.HISTORY -> R.string.show_history
        TopTab.STATS -> R.string.stats
    }

private fun TopTab.icon(): ImageVector =
    when (this) {
        TopTab.SHOWS -> Icons.Default.CalendarMonth
        TopTab.PODCAST -> Icons.Default.Podcasts
        TopTab.VIDEOS -> Icons.Default.OndemandVideo
        TopTab.POSTS -> Icons.AutoMirrored.Filled.Article
        TopTab.HISTORY -> Icons.Default.History
        TopTab.STATS -> Icons.Default.BarChart
    }
