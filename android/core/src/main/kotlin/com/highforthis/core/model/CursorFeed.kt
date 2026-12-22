package com.highforthis.core.model

import com.highforthis.core.api.CachePolicy
import java.util.logging.Level
import java.util.logging.Logger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class FeedPage<Item>(
    val items: List<Item>,
    val endCursor: String? = null,
    val hasNextPage: Boolean = false,
    val years: List<Int>? = null,
)

/** A page that says another follows it, with no cursor to ask for it by or with one already used. */
class PaginationException : Exception("A page's cursor to the next one was missing or repeated")

data class CursorFeedSnapshot<Filter, Item>(
    val filter: Filter? = null,
    val items: List<Item> = emptyList(),
    val years: List<Int> = emptyList(),
    val hasLoaded: Boolean = false,
    val isLoading: Boolean = false,
    val isLoadingMore: Boolean = false,
    val hasNextPage: Boolean = false,
    val error: Throwable? = null,
    /** Whether [error] is from asking for the next page, which [CursorFeed.retry] then asks for again. */
    val nextPageFailed: Boolean = false,
)

/**
 * Handles cursor-based pagination, deduplication, cursor cycle detection, cache-policy
 * propagation, and filter switches for all paginated lists.
 */
class CursorFeed<Filter, Item>(
    private val idOf: (Item) -> String,
    private val loader: suspend (Filter, String?, CachePolicy) -> FeedPage<Item>,
) {
    private data class Request<Filter>(
        val filter: Filter,
        val cursor: String?,
        val policy: CachePolicy,
        val generation: Int? = null,
    )

    private val lock = Any()
    private val loads = PendingLoads<Request<Filter>, List<FeedPage<Item>>>()
    private val loadingMoreIds = mutableSetOf<Int>()
    private var activeFilter: Filter? = null
    private var endCursor: String? = null
    private var visitedCursors = mutableSetOf<String>()
    private var pagePolicy: CachePolicy = CachePolicy.CACHE_FIRST
    private var failedRequest: Request<Filter>? = null
    private var loadError: Throwable? = null

    private val _state = MutableStateFlow(CursorFeedSnapshot<Filter, Item>())
    val state: StateFlow<CursorFeedSnapshot<Filter, Item>> = _state.asStateFlow()

    val items: List<Item>
        get() = _state.value.items

    val years: List<Int>
        get() = _state.value.years

    val hasLoaded: Boolean
        get() = _state.value.hasLoaded

    val isLoading: Boolean
        get() = _state.value.isLoading

    val isLoadingMore: Boolean
        get() = _state.value.isLoadingMore

    val hasNextPage: Boolean
        get() = _state.value.hasNextPage

    val error: Throwable?
        get() = _state.value.error

    /**
     * Loads the first page for [filter], unless that filter has already loaded or is loading.
     * [refresh] loads it from the network regardless, and so does a [generation] (the app's
     * [FreshnessPolicy.generation]) other than the one the feed last loaded in. Either brings back
     * as many pages as were loaded, so the reader keeps their place. The feed keeps the generation
     * itself, so a retained feed that was off screen when the app came back still refreshes the
     * next time its screen loads it.
     */
    suspend fun load(
        filter: Filter,
        refresh: Boolean = false,
        generation: Int? = null,
    ) {
        val replacing: Boolean
        val request: Request<Filter>
        synchronized(lock) {
            val fromNetwork = loads.needsRefresh(generation) || refresh

            val current = _state.value
            val sameFilter = activeFilter == filter
            if (!fromNetwork && sameFilter && (current.hasLoaded || loads.isLoading)) {
                return
            }

            replacing = !sameFilter
            activeFilter = filter
            if (replacing) {
                endCursor = null
                visitedCursors.clear()
                failedRequest = null
                loadError = null
                loadingMoreIds.clear()
                pagePolicy = CachePolicy.CACHE_FIRST
            }

            val policy = if (fromNetwork) CachePolicy.NETWORK_ONLY else CachePolicy.CACHE_FIRST
            request = Request(filter = filter, cursor = null, policy = policy, generation = generation)
        }
        runRequest(
            request = request,
            replacing = replacing,
            isMore = false,
        )
    }

    /** Loads the next page, or asks again for one that failed. */
    suspend fun loadMore() {
        val request: Request<Filter> =
            synchronized(lock) {
                val current = _state.value
                val filter = activeFilter ?: return
                if (loads.isLoading || loadingMoreIds.isNotEmpty()) {
                    return
                }
                val failedNextPage = failedRequest?.takeIf { it.cursor != null && it.filter == filter }
                if (failedNextPage != null) {
                    // Apollo can cache a successful GraphQL response whose pagination data we reject.
                    failedNextPage.copy(policy = CachePolicy.NETWORK_ONLY)
                } else {
                    val cursor = endCursor
                    if (!current.hasNextPage || loadError != null || cursor.isNullOrEmpty()) {
                        return
                    }
                    Request(filter = filter, cursor = cursor, policy = pagePolicy)
                }
            }
        runRequest(
            request = request,
            replacing = false,
            isMore = true,
        )
    }

    suspend fun retry() {
        val failed: Request<Filter> =
            synchronized(lock) {
                val candidate = failedRequest ?: return
                if (activeFilter != candidate.filter || loads.isLoading) return
                // Apollo can cache a successful GraphQL response whose pagination data we reject.
                candidate.copy(policy = CachePolicy.NETWORK_ONLY)
            }
        runRequest(
            request = failed,
            replacing = false,
            isMore = failed.cursor != null,
        )
    }

    private suspend fun runRequest(
        request: Request<Filter>,
        replacing: Boolean,
        isMore: Boolean,
    ) {
        val pageCount: Int
        val id: Int =
            synchronized(lock) {
                pageCount = if (isMore) 1 else visitedCursors.size + 1
                val loadId = loads.begin(replacing = replacing, generation = request.generation)
                if (replacing) {
                    loadingMoreIds.clear()
                    loadError = null
                }
                if (isMore) {
                    loadingMoreIds.add(loadId)
                }

                val base = _state.value
                _state.value =
                    if (replacing) {
                        CursorFeedSnapshot(
                            filter = request.filter,
                            items = emptyList(),
                            years = base.years,
                            hasLoaded = false,
                            isLoading = loads.isLoading,
                            isLoadingMore = false,
                            hasNextPage = false,
                            error = null,
                        )
                    } else {
                        base.copy(
                            filter = request.filter,
                            isLoading = loads.isLoading,
                            isLoadingMore = loadingMoreIds.isNotEmpty(),
                            error = null,
                            nextPageFailed = false,
                        )
                    }
                loadId
            }

        var cancelledError: CancellationException? = null
        val result =
            try {
                val pages = mutableListOf(loader(request.filter, request.cursor, request.policy))
                val seenCursors = mutableSetOf<String>()
                request.cursor?.let(seenCursors::add)
                while (pages.size < pageCount && pages.last().hasNextPage) {
                    val next = pages.last().endCursor
                    if (next.isNullOrEmpty() || !seenCursors.add(next)) break
                    pages += loader(request.filter, next, request.policy)
                }
                currentCoroutineContext().ensureActive()
                Result.success(pages)
            } catch (ce: CancellationException) {
                cancelledError = ce
                Result.failure(ce)
            } catch (t: Throwable) {
                Result.failure(t)
            }

        synchronized(lock) {
            loadingMoreIds.remove(id)
            val published = loads.finish(id, request, result, isCancelled = cancelledError != null)
            if (!loads.isLoading) {
                loadingMoreIds.clear()
            }

            if (published == null) {
                publishError()
            } else {
                val (publishedRequest, publishedResult) = published
                publishedResult.fold(
                    onSuccess = { pages -> applyPages(publishedRequest, pages) },
                    onFailure = { failure ->
                        failedRequest = publishedRequest
                        loadError = failure
                        publishError()
                    },
                )
            }
        }

        cancelledError?.let { throw it }
    }

    /** Publishes the last failure, if there is one, once nothing is loading. */
    private fun publishError() {
        val error = if (loads.isLoading) null else loadError
        _state.value =
            _state.value.copy(
                isLoading = loads.isLoading,
                isLoadingMore = loadingMoreIds.isNotEmpty(),
                error = error,
                nextPageFailed = error != null && failedRequest?.cursor != null,
            )
    }

    private fun applyPages(
        request: Request<Filter>,
        pages: List<FeedPage<Item>>,
    ) {
        val isFirstPage = request.cursor == null
        val cursorSet = if (isFirstPage) mutableSetOf() else visitedCursors.toMutableSet()
        var cursor = request.cursor
        for (page in pages) {
            if (cursor != null) {
                cursorSet.add(cursor)
            }
            cursor = page.endCursor
            if (page.hasNextPage && (cursor.isNullOrEmpty() || cursor in cursorSet)) {
                val paginationError = PaginationException()
                logger.log(Level.WARNING, "Couldn't load next page", paginationError)
                failedRequest = request
                loadError = paginationError
                publishError()
                return
            }
        }

        visitedCursors = cursorSet
        endCursor = cursor
        if (isFirstPage) {
            pagePolicy = request.policy
        }

        val existing = if (isFirstPage) emptyList() else _state.value.items
        val merged = (existing + pages.flatMap { it.items }).distinctBy(idOf)

        val normalizedYears =
            pages
                .first()
                .years
                ?.distinct()
                ?.sortedDescending() ?: _state.value.years
        failedRequest = null
        loadError = null
        _state.value =
            CursorFeedSnapshot(
                filter = request.filter,
                items = merged,
                years = normalizedYears,
                hasLoaded = true,
                isLoading = loads.isLoading,
                isLoadingMore = loadingMoreIds.isNotEmpty(),
                hasNextPage = pages.last().hasNextPage,
                error = null,
            )
    }

    companion object {
        private val logger = Logger.getLogger("CursorFeed")
    }
}
