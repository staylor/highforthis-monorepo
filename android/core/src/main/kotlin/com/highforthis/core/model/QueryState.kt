package com.highforthis.core.model

import com.highforthis.core.api.CachePolicy
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class QuerySnapshot<Query, Data>(
    val loadedQuery: Query? = null,
    val data: Data? = null,
    val isLoading: Boolean = false,
    val error: Throwable? = null,
) {
    /** Errors are hidden while a new request is actively loading. */
    val visibleError: Throwable?
        get() = if (isLoading) null else error
}

/**
 * Owns a detail screen's fetched data, loading state, and error while preventing cancelled
 * or superseded requests from overwriting newer state.
 */
class QueryState<Query, Data>(
    private val loader: suspend (Query, CachePolicy) -> Data,
) {
    private val lock = Any()
    private val loads = PendingLoads<Query, Data>()
    private var activeQuery: Query? = null
    private var lastError: Throwable? = null
    private var loadedGeneration: Int? = null

    private val _state = MutableStateFlow(QuerySnapshot<Query, Data>())
    val state: StateFlow<QuerySnapshot<Query, Data>> = _state.asStateFlow()

    val data: Data?
        get() = _state.value.data

    val isLoading: Boolean
        get() = _state.value.isLoading

    val error: Throwable?
        get() = _state.value.visibleError

    /**
     * Loads [query], unless it has already loaded or is loading. [refresh] loads it from the
     * network regardless, and so does a [generation] (the app's [FreshnessPolicy.generation])
     * other than the one this state last loaded in. The state keeps the generation itself, so
     * retained data that was off screen when the app came back still refreshes the next time
     * its screen loads it.
     */
    suspend fun load(
        query: Query,
        refresh: Boolean = false,
        generation: Int? = null,
    ) {
        val fromNetwork: Boolean
        val id: Int =
            synchronized(lock) {
                val previousGeneration = loadedGeneration
                if (generation != null) {
                    loadedGeneration = generation
                }
                fromNetwork =
                    refresh || (generation != null && previousGeneration != null && previousGeneration != generation)

                val current = _state.value
                val sameQuery = activeQuery == query
                if (!fromNetwork && sameQuery && (current.data != null || loads.isLoading)) {
                    return
                }

                val replacing = !sameQuery
                activeQuery = query
                if (replacing) {
                    lastError = null
                }

                val loadId = loads.begin(replacing = replacing)
                _state.value =
                    QuerySnapshot(
                        loadedQuery = if (replacing) null else current.loadedQuery,
                        data = if (replacing) null else current.data,
                        isLoading = loads.isLoading,
                        error = lastError,
                    )
                loadId
            }

        val policy = if (fromNetwork) CachePolicy.NETWORK_ONLY else CachePolicy.CACHE_FIRST
        var cancelledError: CancellationException? = null
        val result =
            try {
                val value = loader(query, policy)
                currentCoroutineContext().ensureActive()
                Result.success(value)
            } catch (ce: CancellationException) {
                cancelledError = ce
                Result.failure(ce)
            } catch (t: Throwable) {
                Result.failure(t)
            }

        synchronized(lock) {
            val published = loads.finish(id, query, result, isCancelled = cancelledError != null)
            if (published != null) {
                val (publishedQuery, publishedResult) = published
                publishedResult.fold(
                    onSuccess = { value ->
                        lastError = null
                        _state.value =
                            QuerySnapshot(
                                loadedQuery = publishedQuery,
                                data = value,
                                isLoading = loads.isLoading,
                                error = null,
                            )
                    },
                    onFailure = { failure ->
                        lastError = failure
                        val existing = _state.value
                        _state.value =
                            existing.copy(
                                isLoading = loads.isLoading,
                                error = failure,
                            )
                    },
                )
            } else {
                _state.value =
                    _state.value.copy(
                        isLoading = loads.isLoading,
                        error = lastError,
                    )
            }
        }

        cancelledError?.let { throw it }
    }
}
