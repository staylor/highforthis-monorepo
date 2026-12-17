package com.highforthis.ui

import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.snapshots.SnapshotStateList
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchKind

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

    /** The search, where it has no tab of its own. It opens on the results for [text]. */
    data class Search(
        val text: String = "",
    ) : Route

    data class SearchResults(
        val filter: SearchFilter,
    ) : Route
}

internal fun backStacksSaver(): Saver<Map<TopTab, SnapshotStateList<Route>>, Any> =
    listSaver(
        save = { stacks ->
            buildList {
                for (tab in TopTab.entries) {
                    val stack = stacks[tab].orEmpty()
                    for (route in stack) {
                        add(encodeRoute(tab, route))
                    }
                }
            }
        },
        restore = { saved ->
            val restored =
                TopTab.entries.associateWith { mutableStateListOf<Route>() }
            for (fields in saved) {
                val (tab, route) = decodeRoute(fields) ?: continue
                restored.getValue(tab).add(route)
            }
            restored
        },
    )

private fun encodeRoute(
    tab: TopTab,
    route: Route,
): ArrayList<String> =
    when (route) {
        is Route.ShowDetail -> {
            arrayListOf(tab.name, "ShowDetail", route.id, route.title)
        }

        is Route.ShowsFiltered -> {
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

        is Route.ArtistDetail -> {
            arrayListOf(tab.name, "ArtistDetail", route.slug, route.name)
        }

        is Route.VenueDetail -> {
            arrayListOf(tab.name, "VenueDetail", route.slug, route.name)
        }

        is Route.PodcastDetail -> {
            arrayListOf(tab.name, "PodcastDetail", route.id, route.title)
        }

        is Route.PostDetail -> {
            arrayListOf(tab.name, "PostDetail", route.slug, route.title)
        }

        Route.Stats -> {
            arrayListOf(tab.name, "Stats")
        }

        is Route.Search -> {
            arrayListOf(tab.name, "Search", route.text)
        }

        is Route.SearchResults -> {
            arrayListOf(tab.name, "SearchResults", route.filter.kind.name, route.filter.text)
        }
    }

private fun decodeRoute(fields: List<String>): Pair<TopTab, Route>? {
    if (fields.size < 2) return null
    val tab = TopTab.entries.firstOrNull { it.name == fields[0] } ?: return null
    val route =
        when (fields[1]) {
            "ShowDetail" -> {
                if (fields.size < 4) return null
                Route.ShowDetail(id = fields[2], title = fields[3])
            }

            "ShowsFiltered" -> {
                if (fields.size < 7) return null
                val kind = ShowKind.entries.firstOrNull { it.name == fields[2] } ?: return null
                Route.ShowsFiltered(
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
                Route.ArtistDetail(slug = fields[2], name = fields[3])
            }

            "VenueDetail" -> {
                if (fields.size < 4) return null
                Route.VenueDetail(slug = fields[2], name = fields[3])
            }

            "PodcastDetail" -> {
                if (fields.size < 4) return null
                Route.PodcastDetail(id = fields[2], title = fields[3])
            }

            "PostDetail" -> {
                if (fields.size < 4) return null
                Route.PostDetail(slug = fields[2], title = fields[3])
            }

            "Stats" -> {
                Route.Stats
            }

            "Search" -> {
                if (fields.size < 3) return null
                Route.Search(text = fields[2])
            }

            "SearchResults" -> {
                if (fields.size < 4) return null
                val kind = SearchKind.entries.firstOrNull { it.name == fields[2] } ?: return null
                Route.SearchResults(SearchFilter(text = fields[3], kind = kind))
            }

            else -> {
                return null
            }
        }
    return tab to route
}
