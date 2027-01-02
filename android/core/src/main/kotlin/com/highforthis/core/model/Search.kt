package com.highforthis.core.model

import androidx.annotation.StringRes
import com.apollographql.apollo.api.Optional
import com.highforthis.api.SearchQuery
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.api.fragment.Video_video
import com.highforthis.core.R

/** A kind of thing a search finds, in the order the results have them, as on the website. */
enum class SearchKind(
    @param:StringRes val title: Int,
) {
    ARTISTS(R.string.artists),
    VENUES(R.string.venues),
    PLACES(R.string.places),
    SHOWS(R.string.shows),
    VIDEOS(R.string.videos),
    POSTS(R.string.posts),
    PODCASTS(R.string.podcast_episodes),
}

/** All the results of one kind, which a search with more than it has room for links to. */
data class SearchFilter(
    val text: String,
    val kind: SearchKind,
)

/**
 * Something a search found, with what its row says. The classes that Apollo generates for the query number its nodes,
 * from `Node` to `Node6`, and the numbers move when the query changes, so only [page] reads them and nothing names them.
 */
sealed interface SearchResult {
    val id: String

    data class Artist(
        override val id: String,
        val slug: String,
        val name: String,
        val artwork: ArtworkTemplate?,
    ) : SearchResult

    data class Venue(
        override val id: String,
        val slug: String,
        val name: String,
        val place: String?,
    ) : SearchResult

    data class Place(
        val place: Establishment,
    ) : SearchResult {
        override val id: String
            get() = place.id
    }

    data class Show(
        val show: ShowList_show,
    ) : SearchResult {
        override val id: String
            get() = show.id
    }

    data class Video(
        val video: Video_video,
    ) : SearchResult {
        override val id: String
            get() = video.id
    }

    data class Post(
        override val id: String,
        val slug: String,
        val title: String,
        val date: Double?,
        val summary: String?,
    ) : SearchResult

    data class Podcast(
        override val id: String,
        val title: String,
        val date: Double?,
        val durationSeconds: Double?,
        val description: String,
    ) : SearchResult
}

/** The first few results of one kind, and how many there are in all. */
data class SearchGroup(
    val kind: SearchKind,
    val count: Int,
    val results: List<SearchResult>,
) {
    val hasMore: Boolean
        get() = count > results.size
}

/**
 * What a search found: each kind that has something, with its first few results. When [isFuzzy], nothing
 * matched what was typed, so these are only the names spelled most like it.
 */
data class SearchMatches(
    val isFuzzy: Boolean,
    val groups: List<SearchGroup>,
) {
    companion object {
        fun from(search: SearchQuery.Search): SearchMatches =
            SearchMatches(
                isFuzzy = search.fuzzy,
                groups =
                    SearchKind.entries.mapNotNull { kind ->
                        val results = search.page(kind).items
                        if (results.isEmpty()) null else SearchGroup(kind, search.count(kind), results)
                    },
            )
    }
}

/** How many of each kind the search screen shows, before View All. */
const val SEARCH_PREVIEW_COUNT = 4
private const val SEARCH_PAGE_COUNT = 20

/** A few of each kind this device can open. */
fun searchPreviewQuery(
    text: String,
    includeVideos: Boolean,
): SearchQuery = searchQuery(text, includeVideos) { SEARCH_PREVIEW_COUNT }

/** A page of one kind, after the cursor when there is one. */
fun searchPageQuery(
    filter: SearchFilter,
    after: String?,
    includeVideos: Boolean,
): SearchQuery = searchQuery(filter.text, includeVideos, after) { if (it == filter.kind) SEARCH_PAGE_COUNT else 0 }

/** A page size of 0 still counts matches. Exclude videos from ranking on TV, even when paging through another kind. */
private fun searchQuery(
    text: String,
    includeVideos: Boolean,
    after: String? = null,
    first: (SearchKind) -> Int,
): SearchQuery =
    SearchQuery(
        after = Optional.presentIfNotNull(after),
        artists = first(SearchKind.ARTISTS),
        establishments = first(SearchKind.PLACES),
        includeVideos = includeVideos,
        podcasts = first(SearchKind.PODCASTS),
        posts = first(SearchKind.POSTS),
        query = text,
        shows = first(SearchKind.SHOWS),
        venues = first(SearchKind.VENUES),
        videos = if (includeVideos) first(SearchKind.VIDEOS) else 0,
    )

fun SearchQuery.Search.count(kind: SearchKind): Int =
    when (kind) {
        SearchKind.ARTISTS -> artists.count
        SearchKind.VENUES -> venues.count
        SearchKind.PLACES -> establishments.count
        SearchKind.SHOWS -> shows.count ?: 0
        SearchKind.VIDEOS -> videos.count
        SearchKind.POSTS -> posts.count
        SearchKind.PODCASTS -> podcasts.count
    }

fun SearchQuery.Search.page(kind: SearchKind): FeedPage<SearchResult> =
    when (kind) {
        SearchKind.ARTISTS -> {
            FeedPage(
                items =
                    artists.edges.map { (artist) ->
                        SearchResult.Artist(
                            id = artist.id,
                            slug = artist.slug,
                            name = artist.name,
                            artwork = ArtworkTemplate.from(artist.appleMusic?.artwork?.artwork_artwork),
                        )
                    },
                endCursor = artists.pageInfo.endCursor,
                hasNextPage = artists.pageInfo.hasNextPage ?: false,
            )
        }

        SearchKind.VENUES -> {
            FeedPage(
                items =
                    venues.edges.map { (venue) ->
                        SearchResult.Venue(
                            id = venue.id,
                            slug = venue.slug,
                            name = venue.name,
                            place = Place.format(venue.city, venue.state),
                        )
                    },
                endCursor = venues.pageInfo.endCursor,
                hasNextPage = venues.pageInfo.hasNextPage ?: false,
            )
        }

        SearchKind.PLACES -> {
            FeedPage(
                items = establishments.edges.map { SearchResult.Place(Establishment.from(it.node.place_establishment)) },
                endCursor = establishments.pageInfo.endCursor,
                hasNextPage = establishments.pageInfo.hasNextPage ?: false,
            )
        }

        SearchKind.SHOWS -> {
            FeedPage(
                items = shows.edges.map { SearchResult.Show(it.node.showList_show) },
                endCursor = shows.pageInfo.endCursor,
                hasNextPage = shows.pageInfo.hasNextPage ?: false,
            )
        }

        SearchKind.VIDEOS -> {
            FeedPage(
                items = videos.edges.map { SearchResult.Video(it.node.video_video) },
                endCursor = videos.pageInfo.endCursor,
                hasNextPage = videos.pageInfo.hasNextPage ?: false,
            )
        }

        SearchKind.POSTS -> {
            FeedPage(
                items =
                    posts.edges.map { (post) ->
                        SearchResult.Post(
                            id = post.id,
                            slug = post.slug,
                            title = post.title,
                            date = post.date,
                            summary = post.summary,
                        )
                    },
                endCursor = posts.pageInfo.endCursor,
                hasNextPage = posts.pageInfo.hasNextPage ?: false,
            )
        }

        SearchKind.PODCASTS -> {
            FeedPage(
                items =
                    podcasts.edges.map { (podcast) ->
                        SearchResult.Podcast(
                            id = podcast.id,
                            title = podcast.title,
                            date = podcast.date,
                            durationSeconds = podcast.audio?.duration,
                            description = podcast.description,
                        )
                    },
                endCursor = podcasts.pageInfo.endCursor,
                hasNextPage = podcasts.pageInfo.hasNextPage ?: false,
            )
        }
    }
