package com.highforthis.ui

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.AnimatedContentTransitionScope.SlideDirection
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.adaptive.ExperimentalMaterial3AdaptiveApi
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.material3.adaptive.layout.PaneScaffoldDirective
import androidx.compose.material3.adaptive.layout.calculatePaneScaffoldDirective
import androidx.compose.material3.adaptive.navigation.BackNavigationBehavior
import androidx.compose.material3.adaptive.navigation3.ListDetailSceneStrategy
import androidx.compose.material3.adaptive.navigation3.rememberListDetailSceneStrategy
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.retain.retainRetainedValuesStoreRegistry
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.runtime.NavEntryDecorator
import androidx.navigation3.runtime.rememberDecoratedNavEntries
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.scene.Scene
import androidx.navigation3.ui.NavDisplay
import androidx.window.core.layout.WindowSizeClass.Companion.HEIGHT_DP_MEDIUM_LOWER_BOUND
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.playback.PodcastPlayer
import com.highforthis.ui.screens.ArtistDetailScreen
import com.highforthis.ui.screens.PlaceListScreen
import com.highforthis.ui.screens.PlacesScreen
import com.highforthis.ui.screens.PodcastDetailScreen
import com.highforthis.ui.screens.PodcastsScreen
import com.highforthis.ui.screens.PostDetailScreen
import com.highforthis.ui.screens.PostsScreen
import com.highforthis.ui.screens.SearchResultsScreen
import com.highforthis.ui.screens.SearchScreen
import com.highforthis.ui.screens.ShowDetailScreen
import com.highforthis.ui.screens.ShowsScreen
import com.highforthis.ui.screens.StatsScreen
import com.highforthis.ui.screens.VenueDetailScreen
import com.highforthis.ui.screens.VideosScreen

/**
 * A screen in a tab's back stack. The tab's own screen is first and has no [route]. [entryId] stays
 * with the screen even if it moves between tabs, so its saved and retained state stays with it.
 */
internal data class TabScreen(
    val tab: TopTab,
    val index: Int,
    val entryId: Long,
    val route: Route?,
) {
    /** What the screen's state is kept under, so it has to fit in a `Bundle`. */
    val contentKey: String = "entry:$entryId"
}

/**
 * How the window is divided. A tab with [hasDetails] shows its list beside what was opened from it when
 * there are [twoPanes], and the details are laid out for the width that's left to them.
 */
internal data class TabLayout(
    val tabsInRail: Boolean,
    val historyHasTab: Boolean,
    val searchHasTab: Boolean,
    val twoPanes: Boolean,
    val detailsAreWide: Boolean,
)

/** Videos open in another app, places in a sheet, and the stats are a page to read across rather than a list. */
private val TopTab.hasDetails: Boolean
    get() =
        when (this) {
            TopTab.SHOWS, TopTab.PODCAST, TopTab.POSTS, TopTab.HISTORY, TopTab.SEARCH -> true
            TopTab.VIDEOS, TopTab.PLACES, TopTab.STATS -> false
        }

/** The width of the list when it has something beside it. */
internal val ListPaneWidth = 360.dp

/**
 * Two panes at most, next to each other, and nothing between them but the line at the end of the list. A
 * phone on its side is wide enough for two, but so short that a picture would fill the second.
 */
@OptIn(ExperimentalMaterial3AdaptiveApi::class)
@Composable
internal fun rememberPaneDirective(): PaneScaffoldDirective {
    val windowInfo = currentWindowAdaptiveInfoV2()
    return remember(windowInfo) {
        val directive = calculatePaneScaffoldDirective(windowInfo)
        directive.copy(
            maxHorizontalPartitions =
                if (windowInfo.windowSizeClass.isHeightAtLeastBreakpoint(HEIGHT_DP_MEDIUM_LOWER_BOUND)) {
                    minOf(directive.maxHorizontalPartitions, 2)
                } else {
                    1
                },
            horizontalPartitionSpacerSize = 0.dp,
            maxVerticalPartitions = 1,
        )
    }
}

/** Keeps what a screen has loaded while another covers it and while the activity restarts, until it is popped. */
@Composable
private fun <T : Any> rememberRetainedValuesNavEntryDecorator(): NavEntryDecorator<T> {
    val registry = retainRetainedValuesStoreRegistry()
    return remember(registry) {
        NavEntryDecorator(
            onPop = { contentKey -> registry.clearChild(contentKey) },
            decorate = { entry ->
                registry.LocalRetainedValuesStoreProvider(entry.contentKey) { entry.Content() }
            },
        )
    }
}

private const val TAB_METADATA_KEY = "highforthis:tab"

private val Scene<TabScreen>.tab: TopTab?
    get() = entries.last().metadata[TAB_METADATA_KEY] as? TopTab

/** A screen slides in over the one that opened it. Tabs are side by side rather than in order, so they only fade. */
private fun AnimatedContentTransitionScope<Scene<TabScreen>>.transition(direction: SlideDirection): ContentTransform {
    if (initialState.tab != targetState.tab) return fadeIn() togetherWith fadeOut()
    return (slideIntoContainer(direction) { it / SLIDE_FRACTION } + fadeIn()) togetherWith
        (slideOutOfContainer(direction) { it / SLIDE_FRACTION } + fadeOut())
}

private const val SLIDE_FRACTION = 8

/**
 * Every tab's back stack as entries for [TabScreens]. All tabs share one set of decorators so an
 * entry that moves between tabs keeps what it has loaded and its scroll place without being popped.
 */
@Composable
internal fun rememberTabEntries(
    backStacks: TabBackStacks,
    tabRootStates: TabRootStates,
    selections: TabSelections,
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    layout: TabLayout,
): Map<TopTab, List<NavEntry<TabScreen>>> {
    // Entries are only made anew when their back stack changes, so what else changes is read through state.
    val currentFreshnessGeneration by rememberUpdatedState(freshnessGeneration)
    val currentLayout by rememberUpdatedState(layout)

    val allScreens =
        buildList {
            for (tab in TopTab.entries) {
                add(TabScreen(tab = tab, index = 0, entryId = backStacks.rootId(tab), route = null))
                backStacks[tab].forEachIndexed { index, entry ->
                    add(TabScreen(tab = tab, index = index + 1, entryId = entry.id, route = entry.route))
                }
            }
        }

    val decorated =
        rememberDecoratedNavEntries(
            backStack = allScreens,
            entryDecorators =
                listOf(
                    rememberSaveableStateHolderNavEntryDecorator(),
                    rememberRetainedValuesNavEntryDecorator(),
                ),
        ) { screen ->
            NavEntry(key = screen, contentKey = screen.contentKey, metadata = screen.paneMetadata()) {
                val stack = backStacks[screen.tab]
                TabScreenContent(
                    screen = screen,
                    tabRootStates = tabRootStates,
                    selections = selections,
                    client = client,
                    player = player,
                    freshnessGeneration = currentFreshnessGeneration,
                    layout = currentLayout,
                    opened = stack.firstOrNull()?.route,
                    onNavigate = { route ->
                        // What a tab's own list opens takes the place of what was beside it.
                        if (screen.route == null) backStacks.clear(screen.tab)
                        // The History tab's button opens the stats on the artists, whatever they last showed.
                        if (route == Route.Stats) selections.statsSubject = StatsSubject.ARTISTS
                        backStacks.push(screen.tab, route)
                    },
                    onBack = { backStacks.pop(screen.tab) },
                )
            }
        }

    return TopTab.entries.associateWith { tab ->
        decorated.filter { it.metadata[TAB_METADATA_KEY] == tab }
    }
}

@OptIn(ExperimentalMaterial3AdaptiveApi::class)
private fun TabScreen.paneMetadata(): Map<String, Any> =
    mapOf(TAB_METADATA_KEY to tab) +
        when {
            !tab.hasDetails -> {
                emptyMap()
            }

            route == null -> {
                ListDetailSceneStrategy.listPane(sceneKey = tab) { NothingOpened(tab) } +
                    ListDetailSceneStrategy.preferredPaneSize(width = ListPaneWidth)
            }

            else -> {
                ListDetailSceneStrategy.detailPane(sceneKey = tab)
            }
        }

/** Beside a list that nothing has been opened from yet. */
@Composable
private fun NothingOpened(tab: TopTab) {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Icon(
            imageVector = tab.icon(),
            contentDescription = null,
            tint = MaterialTheme.colorScheme.outlineVariant,
            modifier = Modifier.size(96.dp),
        )
    }
}

/** A tab's screens, the last of [entries] on top, or beside the tab's list where [directive] has room for both. */
@OptIn(ExperimentalMaterial3AdaptiveApi::class)
@Composable
internal fun TabScreens(
    entries: List<NavEntry<TabScreen>>,
    directive: PaneScaffoldDirective,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    NavDisplay(
        entries = entries,
        modifier = modifier,
        sceneStrategies =
            listOf(
                rememberListDetailSceneStrategy(
                    backNavigationBehavior = BackNavigationBehavior.PopLatest,
                    directive = directive,
                ),
            ),
        transitionSpec = { transition(SlideDirection.Start) },
        popTransitionSpec = { transition(SlideDirection.End) },
        onBack = onBack,
    )
}

@Composable
private fun TabScreenContent(
    screen: TabScreen,
    tabRootStates: TabRootStates,
    selections: TabSelections,
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    layout: TabLayout,
    opened: Route?,
    onNavigate: (Route) -> Unit,
    onBack: () -> Unit,
) {
    val inPanes = layout.twoPanes && screen.tab.hasDetails
    val wideLayout = if (inPanes) layout.detailsAreWide else layout.tabsInRail

    // A screen is only resumed while nothing is sliding over it, so a second tap doesn't open a second screen.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val navigate: (Route) -> Unit = { route ->
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) onNavigate(route)
    }
    val goBack: (() -> Unit)? =
        if (inPanes && screen.index == 1) {
            // The list it was opened from is still there.
            null
        } else {
            { if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) onBack() }
        }

    // History, Stats and Search keep the same call site whether they are a tab's root or pushed on another
    // tab, so their saved and retained state stays keyed identically when a window resize moves them.
    val isTabRoot = screen.route == null
    val effectiveRoute =
        screen.route
            ?: smallWindowScreens.firstOrNull { it.tab == screen.tab }?.route

    when (val route = effectiveRoute) {
        null -> {
            TabRootContent(
                tab = screen.tab,
                tabRootStates = tabRootStates,
                selections = selections,
                client = client,
                freshnessGeneration = freshnessGeneration,
                wideLayout = layout.tabsInRail && !inPanes,
                onHistory = if (layout.historyHasTab) null else ({ navigate(Route.History) }),
                onSearch = if (layout.searchHasTab) null else ({ navigate(Route.Search) }),
                opened = opened.takeIf { inPanes },
                // The screen that the link replaced can still be sliding away.
                linkedPlace = selections.linkedPlace?.takeIf { it.rootId == screen.entryId }?.slug,
                onNavigate = navigate,
                modifier = if (inPanes) Modifier.listBesideDetails() else Modifier,
            )
        }

        is Route.ShowDetail -> {
            ShowDetailScreen(
                client = client,
                showId = route.id,
                initialTitle = route.title,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = navigate,
                onBack = goBack,
            )
        }

        is Route.ShowsFiltered -> {
            var year by rememberSaveable { mutableStateOf(route.filter.year) }
            ShowsScreen(
                client = client,
                filter = route.filter.copy(year = year),
                onSelectYear = { year = it },
                freshnessGeneration = freshnessGeneration,
                statsHasOwnTab = layout.tabsInRail,
                onNavigate = navigate,
                headerName = route.headerName,
                onBack = goBack,
            )
        }

        is Route.ArtistDetail -> {
            ArtistDetailScreen(
                client = client,
                slug = route.slug,
                initialName = route.name,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = navigate,
                onBack = goBack,
            )
        }

        is Route.VenueDetail -> {
            VenueDetailScreen(
                client = client,
                slug = route.slug,
                initialName = route.name,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = navigate,
                onBack = goBack,
            )
        }

        is Route.PodcastDetail -> {
            PodcastDetailScreen(
                client = client,
                player = player,
                podcastId = route.id,
                initialTitle = route.title,
                freshnessGeneration = freshnessGeneration,
                onBack = goBack,
            )
        }

        is Route.PostDetail -> {
            PostDetailScreen(
                client = client,
                slug = route.slug,
                initialTitle = route.title,
                freshnessGeneration = freshnessGeneration,
                onBack = goBack,
            )
        }

        is Route.PlaceList -> {
            PlaceListScreen(
                state = tabRootStates.places,
                kind = route.kind,
                initialFilters = route.filters,
                freshnessGeneration = freshnessGeneration,
                onBack = goBack,
            )
        }

        Route.History -> {
            ShowsScreen(
                client = client,
                filter = ShowFilter(kind = ShowKind.HISTORY, year = selections.historyYear),
                onSelectYear = { selections.historyYear = it },
                freshnessGeneration = freshnessGeneration,
                statsHasOwnTab = layout.tabsInRail,
                onNavigate = navigate,
                onSearch = if (isTabRoot && !layout.searchHasTab) ({ navigate(Route.Search) }) else null,
                modifier = if (isTabRoot && inPanes) Modifier.listBesideDetails() else Modifier,
                selectedShowId = (opened as? Route.ShowDetail)?.id.takeIf { isTabRoot && inPanes },
                retainedFeed = tabRootStates.historyShows,
                onBack = if (isTabRoot) null else goBack,
            )
        }

        Route.Stats -> {
            StatsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                subject = selections.statsSubject,
                onSelectSubject = { selections.statsSubject = it },
                onNavigate = navigate,
                onSearch = if (isTabRoot && !layout.searchHasTab) ({ navigate(Route.Search) }) else null,
                retainedQueryState = tabRootStates.stats,
                onBack = if (isTabRoot) null else goBack,
            )
        }

        Route.Search -> {
            SearchScreen(
                client = client,
                wantsFocus = selections.searchWantsFocus,
                onFocused = { selections.searchWantsFocus = false },
                freshnessGeneration = freshnessGeneration,
                wideLayout = if (isTabRoot) layout.tabsInRail && !inPanes else wideLayout,
                onNavigate = navigate,
                modifier = if (isTabRoot && inPanes) Modifier.listBesideDetails() else Modifier,
                opened = opened.takeIf { isTabRoot && inPanes },
                onBack = if (isTabRoot) null else goBack,
            )
        }

        is Route.SearchResults -> {
            SearchResultsScreen(
                client = client,
                filter = route.filter,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = navigate,
                onBack = goBack,
            )
        }
    }
}

/** Ends the list with a line, as the details have the same background, and leaves the window's far edge to them. */
@Composable
private fun Modifier.listBesideDetails(): Modifier {
    val line = MaterialTheme.colorScheme.outlineVariant
    return consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.End))
        .drawWithContent {
            drawContent()
            val x = if (layoutDirection == LayoutDirection.Ltr) size.width else 0f
            drawLine(line, start = Offset(x, 0f), end = Offset(x, size.height), strokeWidth = 1.dp.toPx())
        }
}

/** A tab's own screen. [opened] is what is beside it, if it has room for that. */
@Composable
private fun TabRootContent(
    tab: TopTab,
    tabRootStates: TabRootStates,
    selections: TabSelections,
    client: HighForThisClient,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onHistory: (() -> Unit)?,
    onSearch: (() -> Unit)?,
    opened: Route?,
    linkedPlace: String?,
    onNavigate: (Route) -> Unit,
    modifier: Modifier = Modifier,
) {
    when (tab) {
        TopTab.SHOWS -> {
            ShowsScreen(
                client = client,
                filter = ShowFilter(kind = ShowKind.UPCOMING),
                onSelectYear = {},
                freshnessGeneration = freshnessGeneration,
                statsHasOwnTab = true,
                onNavigate = onNavigate,
                onHistory = onHistory,
                onSearch = onSearch,
                modifier = modifier,
                selectedShowId = (opened as? Route.ShowDetail)?.id,
                retainedFeed = tabRootStates.upcomingShows,
            )
        }

        TopTab.PODCAST -> {
            PodcastsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                onSearch = onSearch,
                modifier = modifier,
                selectedPodcastId = (opened as? Route.PodcastDetail)?.id,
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
                onSearch = onSearch,
                modifier = modifier,
                retainedFeed = tabRootStates.videos,
            )
        }

        TopTab.POSTS -> {
            PostsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = onNavigate,
                onSearch = onSearch,
                modifier = modifier,
                selectedPostSlug = (opened as? Route.PostDetail)?.slug,
                retainedFeed = tabRootStates.posts,
            )
        }

        TopTab.PLACES -> {
            PlacesScreen(
                state = tabRootStates.places,
                kind = selections.placeKind,
                onSelectKind = { selections.placeKind = it },
                linkedPlace = linkedPlace,
                onLinkOpened = { selections.linkedPlace = null },
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                onSearch = onSearch,
                modifier = modifier,
            )
        }

        TopTab.HISTORY, TopTab.STATS, TopTab.SEARCH -> {
            error("Handled directly in TabScreenContent: $tab")
        }
    }
}
