package com.highforthis.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.OndemandVideo
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material.icons.filled.Search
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.retain.retain
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.window.core.layout.WindowSizeClass.Companion.HEIGHT_DP_MEDIUM_LOWER_BOUND
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PodcastFeed
import com.highforthis.core.api.PostFeed
import com.highforthis.core.api.ShowFeed
import com.highforthis.core.api.VideoFeed
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.model.WebDeepLinkDestination
import com.highforthis.core.playback.PodcastPlayer
import com.highforthis.ui.components.MiniPlayerBar
import com.highforthis.ui.components.NowPlayingSheet
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow

/**
 * What the tabs' first screens have loaded. Activities come and go as the phone turns or the language
 * changes, and the lists outlive them, with every page the reader asked for.
 */
internal class TabRootStates(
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
 * What the tabs' lists are narrowed to, whom the stats rank, and what's typed in the search. It's kept here rather than
 * in the screens because a link can change it while one of them is showing, and a window that changes size can move the
 * search to another tab.
 */
internal class TabSelections(
    historyYear: Int? = null,
    videoYear: Int? = null,
    statsSubject: StatsSubject = StatsSubject.ARTISTS,
    searchText: String = "",
) {
    var historyYear by mutableStateOf(historyYear)
    var videoYear by mutableStateOf(videoYear)
    var statsSubject by mutableStateOf(statsSubject)
    val searchBox = TextFieldState(searchText)

    companion object {
        val Saver =
            listSaver<TabSelections, Any?>(
                save = { listOf(it.historyYear, it.videoYear, it.statsSubject.name, it.searchBox.text.toString()) },
                restore = { (historyYear, videoYear, subject, searchText) ->
                    TabSelections(
                        historyYear = historyYear as Int?,
                        videoYear = videoYear as Int?,
                        statsSubject = StatsSubject.valueOf(subject as String),
                        searchText = searchText as String,
                    )
                },
            )
    }
}

data class DeepLinkRequest(
    val id: Long,
    val destination: WebDeepLinkDestination,
)

/** A bar at the bottom has room for five. History has a button for the stats, and every tab has one for the search. */
private val bottomTabs = TopTab.entries - setOf(TopTab.STATS, TopTab.SEARCH)

/** The tabs in a window of this size, in order. One that's wide but short has room in its rail for all but the search. */
internal fun tabsIn(
    width: Dp,
    height: Dp,
): List<TopTab> =
    when {
        width < WideLayoutMinWidth -> bottomTabs
        height < HEIGHT_DP_MEDIUM_LOWER_BOUND.dp -> TopTab.entries - TopTab.SEARCH
        else -> TopTab.entries
    }

/** Takes [route] off the stack with whatever it had opened, and returns that, or null if the route isn't there. */
private fun SnapshotStateList<Route>.takeFrom(route: Route): List<Route>? {
    val index = indexOf(route)
    if (index < 0) return null
    val opened = drop(index + 1)
    removeRange(index, size)
    return opened
}

/** From this width the tabs are in a rail at the side. A narrower window has a bar at the bottom. */
internal val WideLayoutMinWidth = 600.dp

@Composable
internal fun AppNavigationRail(
    tabs: List<TopTab>,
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
            for (tab in tabs) {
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
    tabRequests: Flow<TopTab> = emptyFlow(),
) {
    var selectedTab by rememberSaveable { mutableStateOf(TopTab.SHOWS) }
    var showNowPlaying by rememberSaveable { mutableStateOf(false) }
    var handledDeepLinkId by rememberSaveable { mutableLongStateOf(0L) }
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
                TopTab.SEARCH to mutableStateListOf(),
            )
        }

    val episode = player.episodeChanges.collectAsStateWithLifecycle(initialValue = player.currentEpisode).value
    LaunchedEffect(episode) {
        if (episode == null) {
            showNowPlaying = false
        }
    }

    BoxWithConstraints(modifier = modifier.fillMaxSize()) {
        val wideLayout = maxWidth >= WideLayoutMinWidth
        val tabs = tabsIn(maxWidth, maxHeight)

        // The stats and the search have tabs of their own in a large window, and open over another tab in a small one.
        // Folding or unfolding a phone moves them from the one to the other, with whatever they had opened. Turning it on
        // its side leaves the stats over History, which keeps the reader's place in them.
        LaunchedEffect(tabs) {
            val moves =
                listOf(
                    Triple(TopTab.STATS, Route.Stats, TopTab.HISTORY),
                    Triple(TopTab.SEARCH, Route.Search, TopTab.SHOWS),
                )
            for ((tab, route, smallWindowTab) in moves) {
                val own = backStacks.getValue(tab)
                if (selectedTab == tab && tab !in tabs) {
                    backStacks.getValue(smallWindowTab).run {
                        takeFrom(route)
                        add(route)
                        addAll(own)
                    }
                    own.clear()
                    selectedTab = smallWindowTab
                } else if (TopTab.SEARCH in tabs) {
                    // Several tabs can have a search, and the selected one's comes last, to be the one that's kept.
                    for ((other, stack) in backStacks.entries.sortedBy { it.key == selectedTab }) {
                        val opened = stack.takeFrom(route) ?: continue
                        own.clear()
                        own.addAll(opened)
                        if (other == selectedTab) selectedTab = tab
                    }
                }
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

        val onSelectTab: (TopTab) -> Unit = { tab ->
            if (tab == selectedTab) {
                backStacks.getValue(tab).clear()
            } else {
                selectedTab = tab
            }
        }

        val paneDirective = rememberPaneDirective()
        val tabEntries =
            rememberTabEntries(
                backStacks = backStacks,
                tabRootStates = tabRootStates,
                selections = selections,
                client = client,
                player = player,
                freshnessGeneration = freshnessGeneration,
                layout =
                    TabLayout(
                        tabsInRail = wideLayout,
                        searchHasTab = TopTab.SEARCH in tabs,
                        twoPanes = paneDirective.maxHorizontalPartitions > 1,
                        // The rail is about 80 dp wide.
                        detailsAreWide = maxWidth - 80.dp - ListPaneWidth >= WideLayoutMinWidth,
                    ),
            )
        val popCurrent: () -> Unit = { backStacks.getValue(selectedTab).removeLastOrNull() }

        LaunchedEffect(tabRequests) {
            tabRequests.collect { selectedTab = it }
        }

        Surface(modifier = Modifier.fillMaxSize()) {
            if (wideLayout) {
                Row(modifier = Modifier.fillMaxSize()) {
                    AppNavigationRail(tabs, selectedTab, onSelectTab)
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
                            TabScreens(tabEntries.getValue(selectedTab), paneDirective, onBack = popCurrent)
                        }
                        MiniPlayerBar(
                            player = player,
                            onOpenNowPlaying = { showNowPlaying = true },
                            windowInsets =
                                WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.End),
                        )
                    }
                }
            } else {
                Column(modifier = Modifier.fillMaxSize()) {
                    var belowScreen by remember { mutableIntStateOf(0) }
                    Box(
                        modifier =
                            Modifier
                                .weight(1f)
                                .fillMaxWidth()
                                .consumeWindowInsets(NavigationBarDefaults.windowInsets.only(WindowInsetsSides.Bottom))
                                // The keyboard opens over the player and the tabs, so a screen makes room for the rest of it.
                                .consumeWindowInsets(
                                    PaddingValues(bottom = with(LocalDensity.current) { belowScreen.toDp() }),
                                ),
                    ) {
                        TabScreens(tabEntries.getValue(selectedTab), paneDirective, onBack = popCurrent)
                    }
                    Column(modifier = Modifier.onSizeChanged { belowScreen = it.height }) {
                        MiniPlayerBar(
                            player = player,
                            onOpenNowPlaying = { showNowPlaying = true },
                            windowInsets = WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal),
                        )
                        NavigationBar(modifier = Modifier.testTag("bottom-nav")) {
                            for (tab in tabs) {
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

internal fun TopTab.labelRes(): Int =
    when (this) {
        TopTab.SHOWS -> R.string.shows
        TopTab.PODCAST -> R.string.podcast
        TopTab.VIDEOS -> R.string.videos
        TopTab.POSTS -> R.string.posts
        TopTab.HISTORY -> R.string.show_history
        TopTab.STATS -> R.string.stats
        TopTab.SEARCH -> R.string.search
    }

internal fun TopTab.icon(): ImageVector =
    when (this) {
        TopTab.SHOWS -> Icons.Default.CalendarMonth
        TopTab.PODCAST -> Icons.Default.Podcasts
        TopTab.VIDEOS -> Icons.Default.OndemandVideo
        TopTab.POSTS -> Icons.AutoMirrored.Filled.Article
        TopTab.HISTORY -> Icons.Default.History
        TopTab.STATS -> Icons.Default.BarChart
        TopTab.SEARCH -> Icons.Default.Search
    }
