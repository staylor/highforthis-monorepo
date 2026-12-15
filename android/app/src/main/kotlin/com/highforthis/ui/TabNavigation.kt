package com.highforthis.ui

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.AnimatedContentTransitionScope.SlideDirection
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.retain.retainRetainedValuesStoreRegistry
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Modifier
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.runtime.NavEntryDecorator
import androidx.navigation3.runtime.rememberDecoratedNavEntries
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.scene.Scene
import androidx.navigation3.ui.NavDisplay
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.playback.PodcastPlayer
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
 * A screen in a tab's back stack. The tab's own screen is first and has no [route]. [index] tells apart
 * two visits to the same artist.
 */
internal data class TabScreen(
    val tab: TopTab,
    val index: Int,
    val route: Route?,
) {
    /** What the screen's state is kept under, so it has to fit in a `Bundle`. */
    val contentKey: String = "${tab.name}:$index:$route"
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

private val Scene<TabScreen>.tab: String
    get() =
        entries
            .last()
            .contentKey
            .toString()
            .substringBefore(':')

/** A screen slides in over the one that opened it. Tabs are side by side rather than in order, so they only fade. */
private fun AnimatedContentTransitionScope<Scene<TabScreen>>.transition(direction: SlideDirection): ContentTransform {
    if (initialState.tab != targetState.tab) return fadeIn() togetherWith fadeOut()
    return (slideIntoContainer(direction) { it / SLIDE_FRACTION } + fadeIn()) togetherWith
        (slideOutOfContainer(direction) { it / SLIDE_FRACTION } + fadeOut())
}

private const val SLIDE_FRACTION = 8

/**
 * Every tab's back stack as entries for [TabScreens]. They hold what the screens have loaded and their
 * places, so they are remembered above the choice between the wide layout and the narrow one.
 */
@Composable
internal fun rememberTabEntries(
    backStacks: Map<TopTab, SnapshotStateList<Route>>,
    tabRootStates: TabRootStates,
    selections: TabSelections,
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    wideLayout: Boolean,
): Map<TopTab, List<NavEntry<TabScreen>>> {
    // Entries are only made anew when their back stack changes, so what else changes is read through state.
    val currentFreshnessGeneration by rememberUpdatedState(freshnessGeneration)
    val currentWideLayout by rememberUpdatedState(wideLayout)

    return TopTab.entries.associateWith { tab ->
        key(tab) {
            val stack = backStacks.getValue(tab)
            rememberDecoratedNavEntries(
                backStack =
                    buildList {
                        add(TabScreen(tab, index = 0, route = null))
                        stack.forEachIndexed { index, route -> add(TabScreen(tab, index + 1, route)) }
                    },
                entryDecorators =
                    listOf(
                        rememberSaveableStateHolderNavEntryDecorator(),
                        rememberRetainedValuesNavEntryDecorator(),
                    ),
            ) { screen ->
                NavEntry(key = screen, contentKey = screen.contentKey) {
                    TabScreenContent(
                        screen = screen,
                        tabRootStates = tabRootStates,
                        selections = selections,
                        client = client,
                        player = player,
                        freshnessGeneration = currentFreshnessGeneration,
                        wideLayout = currentWideLayout,
                        onNavigate = { route ->
                            // The History tab's button opens the stats on the artists, whatever they last showed.
                            if (route == Route.Stats) selections.statsSubject = StatsSubject.ARTISTS
                            stack.add(route)
                        },
                        onBack = { stack.removeLastOrNull() },
                    )
                }
            }
        }
    }
}

/** A tab's screens, the last of [entries] on top. */
@Composable
internal fun TabScreens(
    entries: List<NavEntry<TabScreen>>,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    NavDisplay(
        entries = entries,
        modifier = modifier,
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
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
    onBack: () -> Unit,
) {
    // A screen is only resumed while nothing is sliding over it, so a second tap doesn't open a second screen.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val navigate: (Route) -> Unit = { route ->
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) onNavigate(route)
    }
    val goBack: () -> Unit = {
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) onBack()
    }

    when (val route = screen.route) {
        null -> {
            TabRootContent(
                tab = screen.tab,
                tabRootStates = tabRootStates,
                selections = selections,
                client = client,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = navigate,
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
                statsHasOwnTab = wideLayout,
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

        Route.Stats -> {
            StatsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                subject = selections.statsSubject,
                onSelectSubject = { selections.statsSubject = it },
                onNavigate = navigate,
                retainedQueryState = tabRootStates.stats,
                onBack = goBack,
            )
        }
    }
}

/** A tab's own screen. */
@Composable
private fun TabRootContent(
    tab: TopTab,
    tabRootStates: TabRootStates,
    selections: TabSelections,
    client: HighForThisClient,
    freshnessGeneration: Int,
    wideLayout: Boolean,
    onNavigate: (Route) -> Unit,
) {
    when (tab) {
        TopTab.SHOWS -> {
            ShowsScreen(
                client = client,
                filter = ShowFilter(kind = ShowKind.UPCOMING),
                onSelectYear = {},
                freshnessGeneration = freshnessGeneration,
                statsHasOwnTab = wideLayout,
                onNavigate = onNavigate,
                retainedFeed = tabRootStates.upcomingShows,
            )
        }

        TopTab.PODCAST -> {
            PodcastsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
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
                retainedFeed = tabRootStates.videos,
            )
        }

        TopTab.POSTS -> {
            PostsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                wideLayout = wideLayout,
                onNavigate = onNavigate,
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
                onNavigate = onNavigate,
                retainedFeed = tabRootStates.historyShows,
            )
        }

        TopTab.STATS -> {
            StatsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                subject = selections.statsSubject,
                onSelectSubject = { selections.statsSubject = it },
                onNavigate = onNavigate,
                retainedQueryState = tabRootStates.stats,
            )
        }
    }
}
