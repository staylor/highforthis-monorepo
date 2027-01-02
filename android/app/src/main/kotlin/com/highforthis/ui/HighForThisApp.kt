package com.highforthis.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.exclude
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.recalculateWindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.OndemandVideo
import androidx.compose.material.icons.filled.Place
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.retain.retain
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PlacesState
import com.highforthis.core.api.PodcastFeed
import com.highforthis.core.api.PostFeed
import com.highforthis.core.api.ShowFeed
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.api.VideoFeed
import com.highforthis.core.api.placesState
import com.highforthis.core.model.PlaceKind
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
    val places: PlacesState = placesState(client)
    val stats: QueryState<Int, ShowStatsQuery.Data> =
        QueryState { leaders, policy ->
            client.data(ShowStatsQuery(leaders = leaders), cachePolicy = policy)
        }
}

/** A place that a link opens, by its slug, in the places' tab that the link started again as [rootId]. */
internal data class LinkedPlace(
    val slug: String,
    val rootId: Long,
)

/**
 * What the tabs' lists are narrowed to, and whom the stats rank. It's kept here rather than in the
 * screens because a link can change it while one of them is showing.
 */
internal class TabSelections(
    historyYear: Int? = null,
    videoYear: Int? = null,
    statsSubject: StatsSubject = StatsSubject.ARTISTS,
    placeKind: PlaceKind = PlaceKind.ALL,
    linkedPlace: LinkedPlace? = null,
) {
    var historyYear by mutableStateOf(historyYear)
    var videoYear by mutableStateOf(videoYear)
    var statsSubject by mutableStateOf(statsSubject)
    var placeKind by mutableStateOf(placeKind)

    /** Null once it has opened. */
    var linkedPlace by mutableStateOf(linkedPlace)

    /** Whether Ctrl+F has asked for the cursor, which the box takes once it's on the screen. */
    var searchWantsFocus by mutableStateOf(false)

    companion object {
        val Saver =
            listSaver<TabSelections, Any?>(
                save = {
                    listOf(
                        it.historyYear,
                        it.videoYear,
                        it.statsSubject.name,
                        it.placeKind.name,
                        it.linkedPlace?.slug,
                        it.linkedPlace?.rootId,
                    )
                },
                restore = { saved ->
                    val (historyYear, videoYear, subject, kind, slug) = saved
                    val rootId = saved[5]
                    TabSelections(
                        historyYear = historyYear as Int?,
                        videoYear = videoYear as Int?,
                        statsSubject = StatsSubject.valueOf(subject as String),
                        placeKind = PlaceKind.valueOf(kind as String),
                        linkedPlace = if (slug is String && rootId is Long) LinkedPlace(slug, rootId) else null,
                    )
                },
            )
    }
}

data class DeepLinkRequest(
    val id: Long,
    val destination: WebDeepLinkDestination,
)

/** Shows has a button for the history, which has one for the stats, and every tab has one for the search. */
private val bottomTabs = TopTab.entries - smallWindowScreens.map { it.tab }.toSet()

/** The tabs in a window of this size, in order. One that's wide but short has room in its rail for all but the search. */
internal fun tabsIn(
    width: Dp,
    height: Dp,
): List<TopTab> =
    when {
        width < WideLayoutMinWidth -> bottomTabs
        height < SearchTabMinHeight -> TopTab.entries - TopTab.SEARCH
        else -> TopTab.entries
    }

/** From this width the tabs are in a rail at the side. A narrower window has a bar at the bottom. */
internal val WideLayoutMinWidth = 600.dp

/** From this height the rail has room for every tab without scrolling. */
internal val SearchTabMinHeight = 560.dp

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
internal fun HighForThisRoot(
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
    deepLink: DeepLinkRequest? = null,
    onDeepLinkHandled: (Long) -> Unit = {},
    keyboardNavigation: Flow<KeyboardCommand.Navigation> = emptyFlow(),
) {
    var selectedTab by rememberSaveable { mutableStateOf(TopTab.SHOWS) }
    var showNowPlaying by rememberSaveable { mutableStateOf(false) }
    var handledDeepLinkId by rememberSaveable { mutableLongStateOf(0L) }
    val tabRootStates = retain(client) { TabRootStates(client) }
    val selections = rememberSaveable(saver = TabSelections.Saver) { TabSelections() }

    val backStacks = rememberSaveable(saver = TabBackStacks.Saver) { TabBackStacks() }

    // Both Places screens share one request. A link can replace one screen with the other
    // while it's loading, so the outgoing screen mustn't cancel the incoming screen's load.
    if (selectedTab == TopTab.PLACES) {
        LaunchedEffect(tabRootStates.places, freshnessGeneration) {
            tabRootStates.places.load(Unfiltered, generation = freshnessGeneration)
        }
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

        // The history, the stats and the search have tabs of their own in a large window, and open over another tab in a
        // small one. Folding or unfolding a phone moves them from the one to the other, with whatever they had opened:
        // the stats go over History, and then both go over Shows. Turning it on its side leaves them there, which keeps
        // the reader's place in them.
        LaunchedEffect(tabs) {
            for ((tab, route, smallWindowTab) in smallWindowScreens) {
                if (selectedTab == tab && tab !in tabs) {
                    backStacks.moveTabToStack(tab = tab, route = route, smallWindowTab = smallWindowTab)
                    selectedTab = smallWindowTab
                } else if (TopTab.SEARCH in tabs) {
                    // Several tabs can have a search, and the selected one's comes last, to be the one that's kept.
                    for (other in TopTab.entries.sortedBy { it == selectedTab }) {
                        if (backStacks.moveStackToTab(fromTab = other, route = route, toTab = tab) && other == selectedTab) {
                            selectedTab = tab
                        }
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
                vararg routes: Route,
            ) {
                // A tab that this window has no room for is a screen over another one.
                val small = smallWindowScreens.firstOrNull { it.tab == tab && tab !in tabs }
                if (small != null) {
                    // One that's already open stays. A second one would share its load, which it cancels as it leaves.
                    if (backStacks[small.over].map { it.route } == listOf(small.route, *routes)) {
                        selectedTab = small.over
                        showNowPlaying = false
                    } else {
                        openOnTab(small.over, small.route, *routes)
                    }
                    return
                }
                backStacks.clear(tab)
                for (route in routes) backStacks.push(tab, route)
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
                    openOnTab(TopTab.STATS)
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

                is WebDeepLinkDestination.Places -> {
                    // A new link should leave any open pin, scroll position and camera behind.
                    backStacks.renewRoot(TopTab.PLACES)
                    selections.placeKind = destination.kind
                    selections.linkedPlace = destination.place?.let { LinkedPlace(slug = it, rootId = backStacks.rootId(TopTab.PLACES)) }
                    if (destination.listed) {
                        openOnTab(TopTab.PLACES, Route.PlaceList(kind = destination.kind, filters = destination.filters))
                    } else {
                        openOnTab(TopTab.PLACES)
                    }
                }
            }
            onDeepLinkHandled(request.id)
        }

        val onSelectTab: (TopTab) -> Unit = { tab ->
            if (tab == selectedTab) {
                backStacks.clear(tab)
            } else {
                selectedTab = tab
            }
        }

        val paneDirective = rememberPaneDirective()
        val layout =
            TabLayout(
                tabsInRail = wideLayout,
                historyHasTab = TopTab.HISTORY in tabs,
                searchHasTab = TopTab.SEARCH in tabs,
                twoPanes = paneDirective.maxHorizontalPartitions > 1,
                // The rail is about 80 dp wide.
                detailsAreWide = maxWidth - 80.dp - ListPaneWidth >= WideLayoutMinWidth,
            )
        val tabEntries =
            rememberTabEntries(
                backStacks = backStacks,
                tabRootStates = tabRootStates,
                selections = selections,
                client = client,
                player = player,
                freshnessGeneration = freshnessGeneration,
                layout = layout,
            )
        val popCurrent: () -> Unit = { backStacks.pop(selectedTab) }

        val currentLayout by rememberUpdatedState(layout)
        LaunchedEffect(keyboardNavigation) {
            keyboardNavigation.collect { command ->
                showNowPlaying = false
                when (command) {
                    is KeyboardCommand.SelectTab -> {
                        selectedTab = command.tab
                    }

                    KeyboardCommand.Search -> {
                        if (currentLayout.searchHasTab) {
                            // What was opened from the search covers it, unless there's room for both.
                            if (!currentLayout.twoPanes) backStacks.clear(TopTab.SEARCH)
                            selectedTab = TopTab.SEARCH
                        } else {
                            // One that's already open comes back to the top.
                            backStacks.revealOrPush(selectedTab, Route.Search)
                        }
                        selections.searchWantsFocus = true
                    }
                }
            }
        }

        // The keyboard opens over the bars, so the screen's insets are worked out from where it is in the window.
        val barsInsets = WindowInsets.safeDrawing.exclude(WindowInsets.ime)
        Surface(modifier = Modifier.fillMaxSize()) {
            if (wideLayout) {
                Row(modifier = Modifier.fillMaxSize()) {
                    AppNavigationRail(tabs, selectedTab, onSelectTab)
                    Column(modifier = Modifier.weight(1f).fillMaxHeight()) {
                        Box(modifier = Modifier.weight(1f).fillMaxWidth().recalculateWindowInsets()) {
                            TabScreens(tabEntries.getValue(selectedTab), paneDirective, onBack = popCurrent)
                        }
                        MiniPlayerBar(
                            player = player,
                            onOpenNowPlaying = { showNowPlaying = true },
                            windowInsets = barsInsets.only(WindowInsetsSides.Bottom + WindowInsetsSides.End),
                        )
                    }
                }
            } else {
                Column(modifier = Modifier.fillMaxSize()) {
                    Box(modifier = Modifier.weight(1f).fillMaxWidth().recalculateWindowInsets()) {
                        TabScreens(tabEntries.getValue(selectedTab), paneDirective, onBack = popCurrent)
                    }
                    MiniPlayerBar(
                        player = player,
                        onOpenNowPlaying = { showNowPlaying = true },
                        windowInsets = barsInsets.only(WindowInsetsSides.Horizontal),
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
        TopTab.PLACES -> R.string.places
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
        TopTab.PLACES -> Icons.Default.Place
        TopTab.HISTORY -> Icons.Default.History
        TopTab.STATS -> Icons.Default.BarChart
        TopTab.SEARCH -> Icons.Default.Search
    }
