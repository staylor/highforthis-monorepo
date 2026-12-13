package com.highforthis.wear.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Article
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.AppScaffold
import androidx.wear.compose.material3.FilledTonalButton
import androidx.wear.compose.material3.Icon
import androidx.wear.compose.material3.SwipeToDismissBox
import androidx.wear.compose.material3.Text
import com.highforthis.core.R
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.WatchShowDestination
import com.highforthis.core.model.WatchShowLink
import com.highforthis.core.playback.PodcastPlayer

sealed interface WearRoute {
    data class Shows(
        val filter: ShowFilter,
        val headerName: String? = null,
    ) : WearRoute

    data class ShowDetail(
        val id: String,
        val title: String,
    ) : WearRoute

    data class ArtistDetail(
        val slug: String,
        val name: String,
    ) : WearRoute

    data class VenueDetail(
        val slug: String,
        val name: String,
    ) : WearRoute

    data object Podcasts : WearRoute

    data class PodcastDetail(
        val id: String,
        val title: String,
    ) : WearRoute

    data object NowPlaying : WearRoute

    data object Posts : WearRoute

    data class PostDetail(
        val slug: String,
        val title: String,
    ) : WearRoute

    data object Stats : WearRoute
}

private fun encodeWearRoute(route: WearRoute): ArrayList<String> =
    when (route) {
        is WearRoute.Shows -> {
            arrayListOf(
                "Shows",
                route.filter.kind.name,
                route.filter.artist.orEmpty(),
                route.filter.venue.orEmpty(),
                route.filter.year
                    ?.toString()
                    .orEmpty(),
                if (route.headerName != null) "1" else "0",
                route.headerName.orEmpty(),
            )
        }

        is WearRoute.ShowDetail -> {
            arrayListOf("ShowDetail", route.id, route.title)
        }

        is WearRoute.ArtistDetail -> {
            arrayListOf("ArtistDetail", route.slug, route.name)
        }

        is WearRoute.VenueDetail -> {
            arrayListOf("VenueDetail", route.slug, route.name)
        }

        WearRoute.Podcasts -> {
            arrayListOf("Podcasts")
        }

        is WearRoute.PodcastDetail -> {
            arrayListOf("PodcastDetail", route.id, route.title)
        }

        WearRoute.NowPlaying -> {
            arrayListOf("NowPlaying")
        }

        WearRoute.Posts -> {
            arrayListOf("Posts")
        }

        is WearRoute.PostDetail -> {
            arrayListOf("PostDetail", route.slug, route.title)
        }

        WearRoute.Stats -> {
            arrayListOf("Stats")
        }
    }

private fun decodeWearRoute(fields: List<String>): WearRoute? {
    if (fields.isEmpty()) return null
    return when (fields[0]) {
        "Shows" -> {
            if (fields.size < 7) return null
            val kind = ShowKind.entries.firstOrNull { it.name == fields[1] } ?: return null
            WearRoute.Shows(
                filter =
                    ShowFilter(
                        kind = kind,
                        artist = fields[2].takeIf { it.isNotEmpty() },
                        venue = fields[3].takeIf { it.isNotEmpty() },
                        year = fields[4].toIntOrNull(),
                    ),
                headerName = if (fields[5] == "1") fields[6] else null,
            )
        }

        "ShowDetail" -> {
            if (fields.size < 3) return null
            WearRoute.ShowDetail(id = fields[1], title = fields[2])
        }

        "ArtistDetail" -> {
            if (fields.size < 3) return null
            WearRoute.ArtistDetail(slug = fields[1], name = fields[2])
        }

        "VenueDetail" -> {
            if (fields.size < 3) return null
            WearRoute.VenueDetail(slug = fields[1], name = fields[2])
        }

        "Podcasts" -> {
            WearRoute.Podcasts
        }

        "PodcastDetail" -> {
            if (fields.size < 3) return null
            WearRoute.PodcastDetail(id = fields[1], title = fields[2])
        }

        "NowPlaying" -> {
            WearRoute.NowPlaying
        }

        "Posts" -> {
            WearRoute.Posts
        }

        "PostDetail" -> {
            if (fields.size < 3) return null
            WearRoute.PostDetail(slug = fields[1], title = fields[2])
        }

        "Stats" -> {
            WearRoute.Stats
        }

        else -> {
            null
        }
    }
}

private fun wearStackSaver() =
    listSaver<SnapshotStateList<WearRoute>, ArrayList<String>>(
        save = { list -> list.map(::encodeWearRoute) },
        restore = { saved ->
            mutableStateListOf<WearRoute>().apply {
                addAll(saved.mapNotNull(::decodeWearRoute))
            }
        },
    )

internal class WearRouteStore {
    private val entries = mutableMapOf<String, Any>()

    @Suppress("UNCHECKED_CAST")
    fun <T : Any> getOrPut(
        key: String,
        factory: () -> T,
    ): T = entries.getOrPut(key, factory) as T

    fun retainOnly(activeRouteKeys: Set<String>) {
        entries.keys.retainAll { entryKey ->
            activeRouteKeys.any { routeKey -> entryKey.startsWith("$routeKey|") }
        }
    }
}

internal val LocalWearRouteStore = compositionLocalOf<WearRouteStore?> { null }
internal val LocalWearRouteKey = compositionLocalOf { HOME_ROUTE_KEY }

@Composable
internal fun <T : Any> rememberWearRouteState(
    slot: String,
    vararg inputs: Any?,
    factory: () -> T,
): T {
    val store = LocalWearRouteStore.current
    val routeKey = LocalWearRouteKey.current
    val inputSignature = inputs.joinToString("|") { it?.toString().orEmpty() }
    val fullKey = "$routeKey|$slot|$inputSignature"
    return remember(store, fullKey) {
        if (store != null) {
            store.getOrPut(fullKey, factory)
        } else {
            factory()
        }
    }
}

private const val HOME_ROUTE_KEY = "wear:home"

private fun wearRouteKey(
    index: Int,
    route: WearRoute,
): String = "wear:$index:$route"

@Composable
fun HighForThisWearRoot(
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    deepLinkUri: String?,
    deepLinkNonce: Int,
    onDeepLinkHandled: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val stack =
        rememberSaveable(saver = wearStackSaver()) {
            mutableStateListOf<WearRoute>().apply {
                when (val initial = WatchShowLink.parse(deepLinkUri)) {
                    is WatchShowDestination.UpcomingList -> {
                        add(WearRoute.Shows(ShowFilter(kind = ShowKind.UPCOMING)))
                    }

                    is WatchShowDestination.ShowDetail -> {
                        add(WearRoute.Shows(ShowFilter(kind = ShowKind.UPCOMING)))
                        add(WearRoute.ShowDetail(id = initial.id, title = initial.title))
                    }

                    null -> {}
                }
            }
        }
    val saveableStateHolder = rememberSaveableStateHolder()
    val routeStore = remember(client) { WearRouteStore() }
    val knownKeys = remember { mutableSetOf<String>() }

    val activeRouteKeys =
        buildSet {
            add(HOME_ROUTE_KEY)
            stack.forEachIndexed { index, route ->
                add(wearRouteKey(index, route))
            }
        }
    LaunchedEffect(activeRouteKeys) {
        val removed = knownKeys - activeRouteKeys
        for (removedKey in removed) {
            saveableStateHolder.removeState(removedKey)
        }
        routeStore.retainOnly(activeRouteKeys)
        knownKeys.clear()
        knownKeys.addAll(activeRouteKeys)
    }

    LaunchedEffect(deepLinkUri, deepLinkNonce) {
        val destination = WatchShowLink.parse(deepLinkUri) ?: return@LaunchedEffect
        val target =
            when (destination) {
                is WatchShowDestination.UpcomingList -> {
                    listOf(WearRoute.Shows(ShowFilter(kind = ShowKind.UPCOMING)))
                }

                is WatchShowDestination.ShowDetail -> {
                    // Push ShowDetail above Upcoming Shows so Back returns to the Upcoming list.
                    listOf(
                        WearRoute.Shows(ShowFilter(kind = ShowKind.UPCOMING)),
                        WearRoute.ShowDetail(id = destination.id, title = destination.title),
                    )
                }
            }
        if (stack.toList() != target) {
            stack.clear()
            stack.addAll(target)
        }
        onDeepLinkHandled()
    }

    val pop: () -> Unit = {
        if (stack.isNotEmpty()) {
            val removedIndex = stack.lastIndex
            val removedRoute = stack.removeAt(removedIndex)
            saveableStateHolder.removeState(wearRouteKey(removedIndex, removedRoute))
        }
    }
    val popNowPlaying: () -> Unit = {
        if (stack.lastOrNull() == WearRoute.NowPlaying) {
            pop()
        }
    }
    val push: (WearRoute) -> Unit = { route -> stack.add(route) }

    val topIndex = stack.lastIndex
    val top = stack.lastOrNull()
    val contentKey = if (top != null) wearRouteKey(topIndex, top) else HOME_ROUTE_KEY
    val backgroundRoute = if (stack.size >= 2) stack[stack.size - 2] else null
    val backgroundKey =
        when {
            top == null -> "wear:empty-bg"
            backgroundRoute != null -> wearRouteKey(stack.size - 2, backgroundRoute)
            else -> HOME_ROUTE_KEY
        }

    BackHandler(enabled = top != null) {
        pop()
    }

    CompositionLocalProvider(LocalWearRouteStore provides routeStore) {
        AppScaffold(modifier = modifier) {
            SwipeToDismissBox(
                onDismissed = pop,
                backgroundKey = backgroundKey,
                contentKey = contentKey,
                userSwipeEnabled = top != null,
            ) { isBackground ->
                if (isBackground && top == null) {
                    // Root screen has no in-app background layer.
                } else {
                    val targetRoute = if (isBackground) backgroundRoute else top
                    val targetKey = if (isBackground) backgroundKey else contentKey
                    key(targetKey) {
                        CompositionLocalProvider(LocalWearRouteKey provides targetKey) {
                            saveableStateHolder.SaveableStateProvider(targetKey) {
                                WearRouteContent(
                                    route = targetRoute,
                                    client = client,
                                    player = player,
                                    freshnessGeneration = freshnessGeneration,
                                    onNavigate = push,
                                    onNowPlayingStopped = popNowPlaying,
                                    modifier = if (isBackground) Modifier.clearAndSetSemantics {} else Modifier,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WearRouteContent(
    route: WearRoute?,
    client: HighForThisClient,
    player: PodcastPlayer,
    freshnessGeneration: Int,
    onNavigate: (WearRoute) -> Unit,
    onNowPlayingStopped: () -> Unit,
    modifier: Modifier = Modifier,
) {
    when (route) {
        null -> {
            WearHomeScreen(
                player = player,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }

        is WearRoute.Shows -> {
            WearShowsScreen(
                client = client,
                initialFilter = route.filter,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
                headerName = route.headerName,
            )
        }

        is WearRoute.ShowDetail -> {
            WearShowDetailScreen(
                client = client,
                showId = route.id,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }

        is WearRoute.ArtistDetail -> {
            WearArtistDetailScreen(
                client = client,
                slug = route.slug,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }

        is WearRoute.VenueDetail -> {
            WearVenueDetailScreen(
                client = client,
                slug = route.slug,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }

        WearRoute.Podcasts -> {
            WearPodcastsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }

        is WearRoute.PodcastDetail -> {
            WearPodcastDetailScreen(
                client = client,
                player = player,
                podcastId = route.id,
                freshnessGeneration = freshnessGeneration,
                modifier = modifier,
            )
        }

        WearRoute.NowPlaying -> {
            WearNowPlayingScreen(
                player = player,
                onStopped = onNowPlayingStopped,
                modifier = modifier,
            )
        }

        WearRoute.Posts -> {
            WearPostsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }

        is WearRoute.PostDetail -> {
            WearPostDetailScreen(
                client = client,
                slug = route.slug,
                freshnessGeneration = freshnessGeneration,
                modifier = modifier,
            )
        }

        WearRoute.Stats -> {
            WearStatsScreen(
                client = client,
                freshnessGeneration = freshnessGeneration,
                onNavigate = onNavigate,
                modifier = modifier,
            )
        }
    }
}

@Composable
private fun WearHomeScreen(
    player: PodcastPlayer,
    onNavigate: (WearRoute) -> Unit,
    modifier: Modifier = Modifier,
) {
    val playback by player.state.collectAsStateWithLifecycle()
    WearScreenList(modifier = modifier) {
        item(key = "home-header") {
            WearScreenTitle(title = stringResource(R.string.app_name))
        }
        if (playback.episode != null) {
            item(key = "home-now-playing") {
                WearHomeLink(
                    title = stringResource(R.string.now_playing),
                    icon = Icons.Default.GraphicEq,
                    tag = "watch-now-playing",
                    onClick = { onNavigate(WearRoute.NowPlaying) },
                )
            }
        }
        item(key = "home-shows") {
            WearHomeLink(
                title = stringResource(R.string.shows),
                icon = Icons.Default.CalendarMonth,
                tag = "watch-shows",
                onClick = { onNavigate(WearRoute.Shows(ShowFilter(kind = ShowKind.UPCOMING))) },
            )
        }
        item(key = "home-podcasts") {
            WearHomeLink(
                title = stringResource(R.string.podcast),
                icon = Icons.Default.Podcasts,
                tag = "watch-podcasts",
                onClick = { onNavigate(WearRoute.Podcasts) },
            )
        }
        item(key = "home-history") {
            WearHomeLink(
                title = stringResource(R.string.show_history_title),
                icon = Icons.Default.History,
                tag = "watch-history",
                onClick = { onNavigate(WearRoute.Shows(ShowFilter(kind = ShowKind.HISTORY))) },
            )
        }
        item(key = "home-posts") {
            WearHomeLink(
                title = stringResource(R.string.posts),
                icon = Icons.AutoMirrored.Filled.Article,
                tag = "watch-posts",
                onClick = { onNavigate(WearRoute.Posts) },
            )
        }
        item(key = "home-stats") {
            WearHomeLink(
                title = stringResource(R.string.stats),
                icon = Icons.Default.BarChart,
                tag = "watch-stats",
                onClick = { onNavigate(WearRoute.Stats) },
            )
        }
    }
}

@Composable
private fun WearHomeLink(
    title: String,
    icon: ImageVector,
    tag: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    FilledTonalButton(
        onClick = onClick,
        icon = {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = WearColors.Accent,
                modifier = Modifier.size(20.dp),
            )
        },
        label = { Text(text = title) },
        modifier = modifier.fillMaxWidth().testTag(tag),
    )
}
