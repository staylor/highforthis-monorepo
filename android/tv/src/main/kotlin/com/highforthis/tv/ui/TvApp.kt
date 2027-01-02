package com.highforthis.tv.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.retain.RetainedValuesStoreRegistry
import androidx.compose.runtime.retain.retain
import androidx.compose.runtime.retain.retainRetainedValuesStoreRegistry
import androidx.compose.runtime.saveable.SaveableStateHolder
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.tv.material3.Icon
import androidx.tv.material3.Tab
import androidx.tv.material3.TabDefaults
import androidx.tv.material3.TabRow
import androidx.tv.material3.Text
import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.R
import com.highforthis.core.api.Feeds
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.PlacesState
import com.highforthis.core.api.PodcastFeed
import com.highforthis.core.api.PostFeed
import com.highforthis.core.api.ShowFeed
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.api.placesState
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.LiveSearch
import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceKind
import com.highforthis.core.model.QueryState
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchKind
import com.highforthis.core.playback.PodcastPlayer
import kotlinx.coroutines.launch

enum class TvTab {
    SHOWS,
    PODCAST,
    POSTS,
    PLACES,
    HISTORY,
    STATS,
    SEARCH,
    SETTINGS,
    NOW_PLAYING,
}

sealed interface TvRoute {
    data class ShowDetail(
        val id: String,
        val title: String,
    ) : TvRoute

    data class ShowsFiltered(
        val filter: ShowFilter,
        val headerName: String,
    ) : TvRoute

    data class ArtistDetail(
        val slug: String,
        val name: String,
    ) : TvRoute

    data class VenueDetail(
        val slug: String,
        val name: String,
    ) : TvRoute

    data class PodcastDetail(
        val id: String,
        val title: String,
    ) : TvRoute

    data class PostDetail(
        val slug: String,
        val title: String,
    ) : TvRoute

    data class PlaceList(
        val kind: PlaceKind,
        val filters: PlaceFilters = PlaceFilters(),
    ) : TvRoute

    data class PlaceDetail(
        val id: String,
    ) : TvRoute {
        /** What a search found, to show when the places haven't loaded, or had before this one was added. It isn't saved. */
        var found: Establishment? = null
            private set

        constructor(found: Establishment) : this(id = found.id) {
            this.found = found
        }
    }

    data class SearchResults(
        val filter: SearchFilter,
    ) : TvRoute
}

/** What the tabs' first screens have loaded, which outlives the activity: a new language starts it again. */
private class TvTabRootStates(
    client: HighForThisClient,
) {
    val upcomingShows: ShowFeed = Feeds.shows(client)
    val historyShows: ShowFeed = Feeds.shows(client)
    val podcasts: PodcastFeed = Feeds.podcasts(client)
    val posts: PostFeed = Feeds.posts(client)
    val places: PlacesState = placesState(client)
    val stats: QueryState<Int, ShowStatsQuery.Data> =
        QueryState { leaders, policy ->
            client.data(ShowStatsQuery(leaders = leaders), cachePolicy = policy)
        }

    // A TV has no screen for a video, so it doesn't look for any.
    val search: LiveSearch = LiveSearch.of(client, includeVideos = false)
}

private fun tvRouteStateKey(
    tab: TvTab,
    index: Int,
    route: TvRoute,
): String = "tv-route:${tab.name}:$index:$route"

private fun tvRootStateKey(tab: TvTab): String = "tv-root:${tab.name}"

/**
 * What each screen in the back stacks keeps while another covers it: its place, which is saved, and
 * what it has loaded, which is only retained. Going back from the screen forgets both.
 */
private class TvRouteStates(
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
private fun rememberTvRouteStates(): TvRouteStates {
    val saved = rememberSaveableStateHolder()
    val retained = retainRetainedValuesStoreRegistry()
    return remember(saved, retained) { TvRouteStates(saved, retained) }
}

@Composable
fun HighForThisTvRoot(
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    modifier: Modifier = Modifier,
) {
    var selectedTab by rememberSaveable { mutableStateOf(TvTab.SHOWS) }
    val episode = player.episodeChanges.collectAsStateWithLifecycle(initialValue = player.currentEpisode).value
    val hasEpisode = episode != null
    val tabFocusRequesters = remember { TvTab.entries.associateWith { FocusRequester() } }
    val routeStates = rememberTvRouteStates()
    val tabRootStates = retain(client) { TvTabRootStates(client) }

    val activeTab = if (!hasEpisode && selectedTab == TvTab.NOW_PLAYING) TvTab.PODCAST else selectedTab
    LaunchedEffect(hasEpisode) {
        if (!hasEpisode && selectedTab == TvTab.NOW_PLAYING) {
            selectedTab = TvTab.PODCAST
        }
    }

    val backStacks =
        rememberSaveable(saver = tvBackStacksSaver()) {
            mapOf<TvTab, SnapshotStateList<TvRoute>>(
                TvTab.SHOWS to mutableStateListOf(),
                TvTab.PODCAST to mutableStateListOf(),
                TvTab.POSTS to mutableStateListOf(),
                TvTab.PLACES to mutableStateListOf(),
                TvTab.HISTORY to mutableStateListOf(),
                TvTab.STATS to mutableStateListOf(),
                TvTab.SEARCH to mutableStateListOf(),
                TvTab.SETTINGS to mutableStateListOf(),
                TvTab.NOW_PLAYING to mutableStateListOf(),
            )
        }

    val currentStack = backStacks.getValue(activeTab)
    BackHandler(enabled = currentStack.isNotEmpty()) {
        if (currentStack.isNotEmpty()) {
            val lastIdx = currentStack.lastIndex
            val removed = currentStack.removeAt(lastIdx)
            routeStates.forget(tvRouteStateKey(activeTab, lastIdx, removed))
        }
    }

    // On a tab's first screen, Back goes up to the tab bar, and from there it leaves the app.
    var contentHasFocus by remember { mutableStateOf(false) }
    BackHandler(enabled = currentStack.isEmpty() && contentHasFocus) {
        tabFocusRequesters.getValue(activeTab).requestFocus()
    }

    // Now Playing is always appended LAST so earlier tabs never reset their stacks.
    val visibleTabs =
        remember(hasEpisode) {
            buildList {
                add(TvTab.SHOWS)
                add(TvTab.PODCAST)
                add(TvTab.POSTS)
                add(TvTab.PLACES)
                add(TvTab.HISTORY)
                add(TvTab.STATS)
                add(TvTab.SEARCH)
                add(TvTab.SETTINGS)
                if (hasEpisode) add(TvTab.NOW_PLAYING)
            }
        }

    val selectedIndex = visibleTabs.indexOf(activeTab).coerceAtLeast(0)

    Column(
        modifier =
            modifier
                .fillMaxSize()
                .background(TvColors.Background),
    ) {
        // Detail screens omit the top tab bar so D-pad focus stays cleanly inside the screen.
        if (currentStack.isEmpty()) {
            Row(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 40.dp, vertical = 20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                TabRow(
                    selectedTabIndex = selectedIndex,
                    modifier = Modifier.focusRestorer(tabFocusRequesters.getValue(activeTab)),
                ) {
                    visibleTabs.forEachIndexed { index, tab ->
                        key(tab) {
                            Tab(
                                selected = index == selectedIndex,
                                onFocus = { selectedTab = tab },
                                onClick = { selectedTab = tab },
                                colors =
                                    TabDefaults.pillIndicatorTabColors(
                                        contentColor = TvColors.OnSurfaceVariant,
                                        selectedContentColor = TvColors.Accent,
                                        focusedContentColor = Color.Black,
                                        focusedSelectedContentColor = Color.Black,
                                    ),
                                modifier =
                                    Modifier
                                        .focusRequester(tabFocusRequesters.getValue(tab))
                                        .testTag("tv-tab-${tab.name.lowercase()}"),
                            ) {
                                val label = stringResource(tab.labelRes())
                                val icon = tab.icon()
                                if (icon != null) {
                                    Icon(
                                        imageVector = icon,
                                        contentDescription = label,
                                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 10.dp).size(22.dp),
                                    )
                                } else {
                                    Text(
                                        text = label,
                                        fontSize = 18.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 10.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth().onFocusChanged { contentHasFocus = it.hasFocus }) {
            TvContentHost(
                tab = activeTab,
                stack = currentStack,
                routeStates = routeStates,
                tabRootStates = tabRootStates,
                client = client,
                player = player,
                freshnessGeneration = freshnessGeneration,
                onSelectPodcastTab = {
                    selectedTab = TvTab.PODCAST
                    try {
                        tabFocusRequesters.getValue(TvTab.PODCAST).requestFocus()
                    } catch (_: IllegalStateException) {
                    }
                },
            )
        }
    }
}

@Composable
private fun TvContentHost(
    tab: TvTab,
    stack: SnapshotStateList<TvRoute>,
    routeStates: TvRouteStates,
    tabRootStates: TvTabRootStates,
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    onSelectPodcastTab: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // A refresh or retry belongs to the tab. Changing screens mustn't cancel their shared request.
    val scope = rememberCoroutineScope()
    val retryPlaces: () -> Unit = { scope.launch { tabRootStates.places.load(Unfiltered, refresh = true) } }
    val topIndex = stack.lastIndex
    val top = stack.lastOrNull()
    // A search opens a place too, and once its route has been saved and restored, only the places have its details.
    if (tab == TvTab.PLACES || top is TvRoute.PlaceDetail) {
        LaunchedEffect(tabRootStates.places, freshnessGeneration) {
            tabRootStates.places.load(Unfiltered, generation = freshnessGeneration)
        }
    }

    val push: (TvRoute) -> Unit = { route -> stack.add(route) }
    if (top != null) {
        val stateKey = tvRouteStateKey(tab, topIndex, top)
        key(stateKey) {
            routeStates.Provider(stateKey) {
                when (top) {
                    is TvRoute.ShowDetail -> {
                        TvShowDetailScreen(
                            client = client,
                            showId = top.id,
                            freshnessGeneration = freshnessGeneration,
                            onNavigate = push,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.ShowsFiltered -> {
                        TvShowsScreen(
                            client = client,
                            initialFilter = top.filter,
                            freshnessGeneration = freshnessGeneration,
                            onNavigate = push,
                            modifier = modifier,
                            headerName = top.headerName,
                        )
                    }

                    is TvRoute.ArtistDetail -> {
                        TvArtistDetailScreen(
                            client = client,
                            slug = top.slug,
                            freshnessGeneration = freshnessGeneration,
                            onNavigate = push,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.VenueDetail -> {
                        TvVenueDetailScreen(
                            client = client,
                            slug = top.slug,
                            freshnessGeneration = freshnessGeneration,
                            onNavigate = push,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.PodcastDetail -> {
                        TvPodcastDetailScreen(
                            client = client,
                            player = player,
                            podcastId = top.id,
                            freshnessGeneration = freshnessGeneration,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.PostDetail -> {
                        TvPostDetailScreen(
                            client = client,
                            slug = top.slug,
                            freshnessGeneration = freshnessGeneration,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.PlaceList -> {
                        TvPlaceListScreen(
                            state = tabRootStates.places,
                            onRetry = retryPlaces,
                            kind = top.kind,
                            initialFilters = top.filters,
                            freshnessGeneration = freshnessGeneration,
                            onNavigate = push,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.PlaceDetail -> {
                        TvPlaceDetailScreen(
                            state = tabRootStates.places,
                            onRetry = retryPlaces,
                            placeId = top.id,
                            found = top.found,
                            freshnessGeneration = freshnessGeneration,
                            modifier = modifier,
                        )
                    }

                    is TvRoute.SearchResults -> {
                        TvSearchResultsScreen(
                            client = client,
                            filter = top.filter,
                            freshnessGeneration = freshnessGeneration,
                            onNavigate = push,
                            modifier = modifier,
                        )
                    }
                }
            }
        }
        return
    }

    val rootKey = tvRootStateKey(tab)
    key(rootKey) {
        routeStates.Provider(rootKey) {
            when (tab) {
                TvTab.SHOWS -> {
                    TvShowsScreen(
                        client = client,
                        initialFilter = ShowFilter(kind = ShowKind.UPCOMING),
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.upcomingShows,
                    )
                }

                TvTab.PODCAST -> {
                    TvPodcastsScreen(
                        client = client,
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.podcasts,
                    )
                }

                TvTab.POSTS -> {
                    TvPostsScreen(
                        client = client,
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.posts,
                    )
                }

                TvTab.PLACES -> {
                    TvPlacesScreen(
                        state = tabRootStates.places,
                        onRetry = retryPlaces,
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                    )
                }

                TvTab.HISTORY -> {
                    TvShowsScreen(
                        client = client,
                        initialFilter = ShowFilter(kind = ShowKind.HISTORY),
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                        retainedFeed = tabRootStates.historyShows,
                    )
                }

                TvTab.STATS -> {
                    TvStatsScreen(
                        client = client,
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                        retainedQueryState = tabRootStates.stats,
                    )
                }

                TvTab.SEARCH -> {
                    TvSearchScreen(
                        search = tabRootStates.search,
                        freshnessGeneration = freshnessGeneration,
                        onNavigate = push,
                        modifier = modifier,
                    )
                }

                TvTab.SETTINGS -> {
                    TvSettingsScreen(modifier = modifier)
                }

                TvTab.NOW_PLAYING -> {
                    TvNowPlayingScreen(
                        player = player,
                        onStopped = onSelectPodcastTab,
                        modifier = modifier,
                    )
                }
            }
        }
    }
}

private fun tvBackStacksSaver(): Saver<Map<TvTab, SnapshotStateList<TvRoute>>, Any> =
    listSaver(
        save = { stacks ->
            buildList {
                for (tab in TvTab.entries) {
                    for (route in stacks[tab].orEmpty()) {
                        add(encodeTvRoute(tab, route))
                    }
                }
            }
        },
        restore = { saved ->
            val restored = TvTab.entries.associateWith { mutableStateListOf<TvRoute>() }
            for (fields in saved) {
                val (tab, route) = decodeTvRoute(fields) ?: continue
                restored.getValue(tab).add(route)
            }
            restored
        },
    )

private fun encodeTvRoute(
    tab: TvTab,
    route: TvRoute,
): ArrayList<String> =
    when (route) {
        is TvRoute.ShowDetail -> {
            arrayListOf(tab.name, "ShowDetail", route.id, route.title)
        }

        is TvRoute.ShowsFiltered -> {
            arrayListOf(
                tab.name,
                "ShowsFiltered",
                route.filter.kind.name,
                route.filter.artist.orEmpty(),
                route.filter.venue.orEmpty(),
                route.filter.year
                    ?.toString()
                    .orEmpty(),
                route.headerName,
            )
        }

        is TvRoute.ArtistDetail -> {
            arrayListOf(tab.name, "ArtistDetail", route.slug, route.name)
        }

        is TvRoute.VenueDetail -> {
            arrayListOf(tab.name, "VenueDetail", route.slug, route.name)
        }

        is TvRoute.PodcastDetail -> {
            arrayListOf(tab.name, "PodcastDetail", route.id, route.title)
        }

        is TvRoute.PostDetail -> {
            arrayListOf(tab.name, "PostDetail", route.slug, route.title)
        }

        is TvRoute.PlaceList -> {
            arrayListOf(
                tab.name,
                "PlaceList",
                route.kind.name,
                route.filters.cuisine.orEmpty(),
                route.filters.neighborhood.orEmpty(),
            )
        }

        is TvRoute.PlaceDetail -> {
            arrayListOf(tab.name, "PlaceDetail", route.id)
        }

        is TvRoute.SearchResults -> {
            arrayListOf(tab.name, "SearchResults", route.filter.text, route.filter.kind.name)
        }
    }

private fun decodeTvRoute(fields: List<String>): Pair<TvTab, TvRoute>? {
    if (fields.size < 2) return null
    val tab = TvTab.entries.firstOrNull { it.name == fields[0] } ?: return null
    val route =
        when (fields[1]) {
            "ShowDetail" -> {
                if (fields.size < 4) return null
                TvRoute.ShowDetail(id = fields[2], title = fields[3])
            }

            "ShowsFiltered" -> {
                if (fields.size < 7) return null
                val kind = ShowKind.entries.firstOrNull { it.name == fields[2] } ?: return null
                TvRoute.ShowsFiltered(
                    filter =
                        ShowFilter(
                            kind = kind,
                            artist = fields[3].takeIf { it.isNotEmpty() },
                            venue = fields[4].takeIf { it.isNotEmpty() },
                            year = fields[5].toIntOrNull(),
                        ),
                    headerName = fields[6],
                )
            }

            "ArtistDetail" -> {
                if (fields.size < 4) return null
                TvRoute.ArtistDetail(slug = fields[2], name = fields[3])
            }

            "VenueDetail" -> {
                if (fields.size < 4) return null
                TvRoute.VenueDetail(slug = fields[2], name = fields[3])
            }

            "PodcastDetail" -> {
                if (fields.size < 4) return null
                TvRoute.PodcastDetail(id = fields[2], title = fields[3])
            }

            "PostDetail" -> {
                if (fields.size < 4) return null
                TvRoute.PostDetail(slug = fields[2], title = fields[3])
            }

            "PlaceList" -> {
                if (fields.size < 5) return null
                val kind = PlaceKind.entries.firstOrNull { it.name == fields[2] } ?: return null
                TvRoute.PlaceList(
                    kind = kind,
                    filters =
                        PlaceFilters(
                            cuisine = fields[3].takeIf { it.isNotEmpty() },
                            neighborhood = fields[4].takeIf { it.isNotEmpty() },
                        ),
                )
            }

            "PlaceDetail" -> {
                if (fields.size < 3) return null
                TvRoute.PlaceDetail(id = fields[2])
            }

            "SearchResults" -> {
                if (fields.size < 4) return null
                val kind = SearchKind.entries.firstOrNull { it.name == fields[3] } ?: return null
                TvRoute.SearchResults(SearchFilter(text = fields[2], kind = kind))
            }

            else -> {
                return null
            }
        }
    return tab to route
}

/**
 * The symbol that stands for a tab without its name. With every name, the tabs would be wider than the screen in Spanish
 * and French, and the last of them would be off it.
 */
private fun TvTab.icon(): ImageVector? =
    when (this) {
        TvTab.STATS -> Icons.Default.BarChart
        TvTab.SEARCH -> Icons.Default.Search
        TvTab.SETTINGS -> Icons.Default.Settings
        TvTab.NOW_PLAYING -> Icons.Default.GraphicEq
        else -> null
    }

private fun TvTab.labelRes(): Int =
    when (this) {
        TvTab.SHOWS -> R.string.shows
        TvTab.PODCAST -> R.string.podcast
        TvTab.POSTS -> R.string.posts
        TvTab.PLACES -> R.string.places
        TvTab.HISTORY -> R.string.show_history
        TvTab.STATS -> R.string.stats
        TvTab.SEARCH -> R.string.search
        TvTab.SETTINGS -> R.string.settings
        TvTab.NOW_PLAYING -> R.string.now_playing
    }
