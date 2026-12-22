package com.highforthis.ui

import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.runtime.snapshots.SnapshotStateMap
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchKind
import kotlin.math.max

enum class TopTab {
    SHOWS,
    PODCAST,
    VIDEOS,
    POSTS,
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

/**
 * Every tab's back stack and root-screen identity. Moving stats or a search between its own tab and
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
        rootIds[tab] = nextId++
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
