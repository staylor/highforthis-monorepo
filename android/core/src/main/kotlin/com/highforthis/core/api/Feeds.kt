package com.highforthis.core.api

import com.apollographql.apollo.api.Optional
import com.highforthis.api.PodcastsQuery
import com.highforthis.api.PostsQuery
import com.highforthis.api.ShowsQuery
import com.highforthis.api.VideosQuery
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.api.fragment.Video_video
import com.highforthis.api.type.EntityArg
import com.highforthis.core.model.CursorFeed
import com.highforthis.core.model.FeedPage
import com.highforthis.core.model.SearchFilter
import com.highforthis.core.model.SearchResult
import com.highforthis.core.model.page
import com.highforthis.core.model.searchPageQuery

enum class ShowKind {
    UPCOMING,
    HISTORY,
}

data class ShowFilter(
    val kind: ShowKind,
    val artist: String? = null,
    val venue: String? = null,
    /** Selected year. History tab starts with null (`mostRecentYear = true`) until another year is chosen. */
    val year: Int? = null,
) {
    /**
     * The History tab loads one year at a time. Artist and venue filtered lists load all years.
     */
    val isByYear: Boolean
        get() = kind == ShowKind.HISTORY && artist == null && venue == null
}

data class VideoFilter(
    val year: Int? = null,
)

data object Unfiltered

typealias ShowFeed = CursorFeed<ShowFilter, ShowList_show>
typealias VideoFeed = CursorFeed<VideoFilter, Video_video>
typealias PostFeed = CursorFeed<Unfiltered, PostsQuery.Node>
typealias PodcastFeed = CursorFeed<Unfiltered, PodcastsQuery.Node>
typealias SearchFeed = CursorFeed<SearchFilter, SearchResult>

fun buildShowsQuery(
    filter: ShowFilter,
    after: String? = null,
    refresh: Boolean = false,
    needsYears: Boolean = false,
): ShowsQuery =
    ShowsQuery(
        after = Optional.presentIfNotNull(after),
        artist = Optional.presentIfNotNull(filter.artist?.let { EntityArg(slug = Optional.present(it)) }),
        attended = if (filter.kind == ShowKind.HISTORY) Optional.present(true) else Optional.absent(),
        first = if (filter.isByYear) 100 else 50,
        includeYears = after == null && filter.kind == ShowKind.HISTORY && (filter.year == null || refresh || needsYears),
        latest = if (filter.kind == ShowKind.UPCOMING) Optional.present(true) else Optional.absent(),
        mostRecentYear = if (filter.isByYear && filter.year == null) Optional.present(true) else Optional.absent(),
        venue = Optional.presentIfNotNull(filter.venue?.let { EntityArg(slug = Optional.present(it)) }),
        year = Optional.presentIfNotNull(filter.year),
    )

object Feeds {
    fun shows(client: HighForThisClient = HighForThisClient.shared): ShowFeed {
        var feedRef: ShowFeed? = null
        val created: ShowFeed =
            CursorFeed(idOf = { it.id }) { filter, cursor, policy ->
                val query =
                    buildShowsQuery(
                        filter = filter,
                        after = cursor,
                        refresh = policy == CachePolicy.NETWORK_ONLY,
                        needsYears = feedRef?.years.isNullOrEmpty(),
                    )
                val shows = client.data(query, cachePolicy = policy).shows ?: client.missingData(query)
                FeedPage(
                    items = shows.edges.map { it.node.showList_show },
                    endCursor = shows.pageInfo.endCursor,
                    hasNextPage = shows.pageInfo.hasNextPage ?: false,
                    years = shows.years,
                )
            }
        feedRef = created
        return created
    }

    fun videos(client: HighForThisClient = HighForThisClient.shared): VideoFeed =
        CursorFeed(idOf = { it.id }) { filter, cursor, policy ->
            val query =
                VideosQuery(
                    after = Optional.presentIfNotNull(cursor),
                    first = 20,
                    includeYears = cursor == null,
                    year = Optional.presentIfNotNull(filter.year),
                )
            val videos = client.data(query, cachePolicy = policy).videos ?: client.missingData(query)
            FeedPage(
                items = videos.edges.map { it.node.video_video },
                endCursor = videos.pageInfo.endCursor,
                hasNextPage = videos.pageInfo.hasNextPage ?: false,
                years = videos.years,
            )
        }

    fun posts(client: HighForThisClient = HighForThisClient.shared): PostFeed =
        CursorFeed(idOf = { it.id }) { _, cursor, policy ->
            val query =
                PostsQuery(
                    after = Optional.presentIfNotNull(cursor),
                    first = 20,
                )
            val posts = client.data(query, cachePolicy = policy).posts ?: client.missingData(query)
            FeedPage(
                items = posts.edges.map { it.node },
                endCursor = posts.pageInfo.endCursor,
                hasNextPage = posts.pageInfo.hasNextPage ?: false,
            )
        }

    fun podcasts(client: HighForThisClient = HighForThisClient.shared): PodcastFeed =
        CursorFeed(idOf = { it.id }) { _, cursor, policy ->
            val query =
                PodcastsQuery(
                    after = Optional.presentIfNotNull(cursor),
                    first = 20,
                )
            val podcasts = client.data(query, cachePolicy = policy).podcasts ?: client.missingData(query)
            FeedPage(
                items = podcasts.edges.map { it.node },
                endCursor = podcasts.pageInfo.endCursor,
                hasNextPage = podcasts.pageInfo.hasNextPage ?: false,
            )
        }

    /** Every result of the filter's kind, best match first. */
    fun search(
        client: HighForThisClient = HighForThisClient.shared,
        includeVideos: Boolean = true,
    ): SearchFeed =
        CursorFeed(idOf = { it.id }) { filter, cursor, policy ->
            val query = searchPageQuery(filter, after = cursor, includeVideos = includeVideos)
            client.data(query, cachePolicy = policy).search.page(filter.kind)
        }
}
