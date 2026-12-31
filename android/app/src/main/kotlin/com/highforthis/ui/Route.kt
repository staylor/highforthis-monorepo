package com.highforthis.ui

import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.runtime.snapshots.SnapshotStateMap
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceKind
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchKind
import kotlin.math.max

enum class TopTab {
    SHOWS,
    PODCAST,
    VIDEOS,
    POSTS,
    PLACES,
    HISTORY,
    STATS,
    SEARCH,
}

sealed interface Route {
    data class ShowDetail(
        val id: String,
        val title: String,
    ) : Route

    data class ShowsFiltered(
        val filter: ShowFilter,
        val headerName: String,
    ) : Route

    data class ArtistDetail(
        val slug: String,
        val name: String,
    ) : Route

    data class VenueDetail(
        val slug: String,
        val name: String,
    ) : Route

    data class PodcastDetail(
        val id: String,
        val title: String,
    ) : Route

    data class PostDetail(
        val slug: String,
        val title: String,
    ) : Route

    /** A list of the places, which the reader can narrow further. Without [filters] it starts with all of them. */
    data class PlaceList(
        val kind: PlaceKind,
        val filters: PlaceFilters = PlaceFilters(),
    ) : Route

    /** The shows we've been to, where they have no tab of their own. */
    data object History : Route

    /** The stats, where they have no tab of their own. */
    data object Stats : Route

    /** The search, where it has no tab of its own. */
    data object Search : Route

    data class SearchResults(
        val filter: SearchFilter,
    ) : Route
}

/** A pushed screen with an identity that stays with it even when it moves between tabs. */
internal data class StackEntry(
    val id: Long,
    val route: Route,
)

/** A [tab] that a small window has no room for. There its screen is [route], and opens over the tab [over]. */
internal data class SmallWindowScreen(
    val tab: TopTab,
    val route: Route,
    val over: TopTab,
)

/**
 * The tabs that aren't in a phone's bar, which has room for five. This is the one place that says which they are. One
 * that opens over another in the list comes before it, so that it goes along when that one moves.
 */
internal val smallWindowScreens =
    listOf(
        SmallWindowScreen(TopTab.STATS, Route.Stats, over = TopTab.HISTORY),
        SmallWindowScreen(TopTab.HISTORY, Route.History, over = TopTab.SHOWS),
        SmallWindowScreen(TopTab.SEARCH, Route.Search, over = TopTab.SHOWS),
    )

/**
 * Every tab's back stack and root-screen identity. Moving the history, the stats or a search between its own tab and
 * another tab carries the entry IDs along, so each screen's saved and retained state moves with it.
 */
internal class TabBackStacks(
    private val stacks: Map<TopTab, SnapshotStateList<StackEntry>> =
        TopTab.entries.associateWith { mutableStateListOf() },
    private val rootIds: SnapshotStateMap<TopTab, Long> =
        mutableStateMapOf<TopTab, Long>().apply {
            for (tab in TopTab.entries) {
                put(tab, tab.ordinal.toLong() + 1L)
            }
        },
    private var nextId: Long = TopTab.entries.size.toLong() + 1L,
) {
    operator fun get(tab: TopTab): List<StackEntry> = stacks.getValue(tab)

    fun rootId(tab: TopTab): Long = rootIds.getValue(tab)

    fun renewRoot(tab: TopTab) {
        rootIds[tab] = nextId++
    }

    fun push(
        tab: TopTab,
        route: Route,
    ) {
        stacks.getValue(tab).add(StackEntry(nextId++, route))
    }

    fun clear(tab: TopTab) {
        stacks.getValue(tab).clear()
    }

    fun pop(tab: TopTab) {
        stacks.getValue(tab).removeLastOrNull()
    }

    /** Brings an existing [route] back to the top of [tab], or pushes a fresh one. */
    fun revealOrPush(
        tab: TopTab,
        route: Route,
    ) {
        val stack = stacks.getValue(tab)
        val index = stack.indexOfFirst { it.route == route }
        if (index >= 0) {
            stack.removeRange(index + 1, stack.size)
        } else {
            stack.add(StackEntry(nextId++, route))
        }
    }

    /** Moves [tab]'s root and stack onto [smallWindowTab] as [route] + what it had opened. */
    fun moveTabToStack(
        tab: TopTab,
        route: Route,
        smallWindowTab: TopTab,
    ) {
        val own = stacks.getValue(tab)
        val movedRootId = rootIds.getValue(tab)
        // Give the hidden tab root an unused ID so every active entry keeps a unique contentKey.
        renewRoot(tab)
        val target = stacks.getValue(smallWindowTab)
        takeFrom(target, route)
        target.add(StackEntry(movedRootId, route))
        target.addAll(own)
        own.clear()
    }

    /** Moves [route] and whatever it opened off [fromTab] into [toTab], returning true if found. */
    fun moveStackToTab(
        fromTab: TopTab,
        route: Route,
        toTab: TopTab,
    ): Boolean {
        if (fromTab == toTab) return false
        val (movedRoot, opened) = takeFrom(stacks.getValue(fromTab), route) ?: return false
        val own = stacks.getValue(toTab)
        rootIds[toTab] = movedRoot.id
        own.clear()
        own.addAll(opened)
        return true
    }

    private fun takeFrom(
        stack: SnapshotStateList<StackEntry>,
        route: Route,
    ): Pair<StackEntry, List<StackEntry>>? {
        val index = stack.indexOfFirst { it.route == route }
        if (index < 0) return null
        val root = stack[index]
        val opened = stack.drop(index + 1)
        stack.removeRange(index, stack.size)
        return root to opened
    }

    companion object {
        val Saver: Saver<TabBackStacks, Any> =
            listSaver(
                save = { state ->
                    buildList {
                        add(arrayListOf("NEXT", state.nextId.toString()))
                        for (tab in TopTab.entries) {
                            add(arrayListOf("ROOT", tab.name, state.rootIds.getValue(tab).toString()))
                        }
                        for (tab in TopTab.entries) {
                            for (entry in state.stacks.getValue(tab)) {
                                add(encodeEntry(tab, entry))
                            }
                        }
                    }
                },
                restore = { saved ->
                    val stacks = TopTab.entries.associateWith { mutableStateListOf<StackEntry>() }
                    val rootIds =
                        mutableStateMapOf<TopTab, Long>().apply {
                            for (tab in TopTab.entries) {
                                put(tab, tab.ordinal.toLong() + 1L)
                            }
                        }
                    var nextId = TopTab.entries.size.toLong() + 1L
                    for (fields in saved) {
                        when (fields.firstOrNull()) {
                            "NEXT" -> {
                                fields.getOrNull(1)?.toLongOrNull()?.let { nextId = max(nextId, it) }
                            }

                            "ROOT" -> {
                                val tab = fields.getOrNull(1)?.let { name -> TopTab.entries.firstOrNull { it.name == name } }
                                val id = fields.getOrNull(2)?.toLongOrNull()
                                if (tab != null && id != null) {
                                    rootIds[tab] = id
                                    nextId = max(nextId, id + 1L)
                                }
                            }

                            else -> {
                                val (tab, entry) = decodeEntry(fields) ?: continue
                                stacks.getValue(tab).add(entry)
                                nextId = max(nextId, entry.id + 1L)
                            }
                        }
                    }
                    TabBackStacks(stacks = stacks, rootIds = rootIds, nextId = nextId)
                },
            )
    }
}

private fun encodeEntry(
    tab: TopTab,
    entry: StackEntry,
): ArrayList<String> =
    arrayListOf<String>().apply {
        add(tab.name)
        add(entry.id.toString())
        addAll(encodeRoute(entry.route))
    }

private fun encodeRoute(route: Route): List<String> =
    when (route) {
        is Route.ShowDetail -> {
            listOf("ShowDetail", route.id, route.title)
        }

        is Route.ShowsFiltered -> {
            listOf(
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

        is Route.ArtistDetail -> {
            listOf("ArtistDetail", route.slug, route.name)
        }

        is Route.VenueDetail -> {
            listOf("VenueDetail", route.slug, route.name)
        }

        is Route.PodcastDetail -> {
            listOf("PodcastDetail", route.id, route.title)
        }

        is Route.PostDetail -> {
            listOf("PostDetail", route.slug, route.title)
        }

        is Route.PlaceList -> {
            listOf(
                "PlaceList",
                route.kind.name,
                route.filters.cuisine.orEmpty(),
                route.filters.neighborhood.orEmpty(),
            )
        }

        Route.History -> {
            listOf("History")
        }

        Route.Stats -> {
            listOf("Stats")
        }

        Route.Search -> {
            listOf("Search")
        }

        is Route.SearchResults -> {
            listOf("SearchResults", route.filter.kind.name, route.filter.text)
        }
    }

private fun decodeEntry(fields: List<String>): Pair<TopTab, StackEntry>? {
    if (fields.size < 3) return null
    val tab = TopTab.entries.firstOrNull { it.name == fields[0] } ?: return null
    val id = fields[1].toLongOrNull() ?: return null
    val route = decodeRoute(fields.subList(2, fields.size)) ?: return null
    return tab to StackEntry(id = id, route = route)
}

private fun decodeRoute(fields: List<String>): Route? =
    when (fields.firstOrNull()) {
        "ShowDetail" -> {
            if (fields.size < 3) return null
            Route.ShowDetail(id = fields[1], title = fields[2])
        }

        "ShowsFiltered" -> {
            if (fields.size < 6) return null
            val kind = ShowKind.entries.firstOrNull { it.name == fields[1] } ?: return null
            Route.ShowsFiltered(
                filter =
                    ShowFilter(
                        kind = kind,
                        artist = fields[2].takeIf { it.isNotEmpty() },
                        venue = fields[3].takeIf { it.isNotEmpty() },
                        year = fields[4].toIntOrNull(),
                    ),
                headerName = fields[5],
            )
        }

        "ArtistDetail" -> {
            if (fields.size < 3) return null
            Route.ArtistDetail(slug = fields[1], name = fields[2])
        }

        "VenueDetail" -> {
            if (fields.size < 3) return null
            Route.VenueDetail(slug = fields[1], name = fields[2])
        }

        "PodcastDetail" -> {
            if (fields.size < 3) return null
            Route.PodcastDetail(id = fields[1], title = fields[2])
        }

        "PostDetail" -> {
            if (fields.size < 3) return null
            Route.PostDetail(slug = fields[1], title = fields[2])
        }

        "PlaceList" -> {
            if (fields.size < 4) return null
            val kind = PlaceKind.entries.firstOrNull { it.name == fields[1] } ?: return null
            Route.PlaceList(
                kind = kind,
                filters =
                    PlaceFilters(
                        cuisine = fields[2].takeIf { it.isNotEmpty() },
                        neighborhood = fields[3].takeIf { it.isNotEmpty() },
                    ),
            )
        }

        "History" -> {
            Route.History
        }

        "Stats" -> {
            Route.Stats
        }

        "Search" -> {
            Route.Search
        }

        "SearchResults" -> {
            if (fields.size < 3) return null
            val kind = SearchKind.entries.firstOrNull { it.name == fields[1] } ?: return null
            Route.SearchResults(SearchFilter(text = fields[2], kind = kind))
        }

        else -> {
            null
        }
    }
