package com.highforthis.core.model

import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.HighForThisClient
import kotlin.time.Duration.Companion.milliseconds
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

data class SearchSnapshot(
    /** What was typed for the [matches]. It's behind what's in the box while the next answer is on its way. */
    val text: String = "",
    /** What it found, or null before it has searched for anything. */
    val matches: SearchMatches? = null,
    val isLoading: Boolean = false,
    /** Why the last search failed. It's null while another is loading. */
    val error: Throwable? = null,
)

/**
 * Searches as the reader types. It waits for a pause in the typing before it asks, so a word takes one request rather
 * than one a letter, and what it last found stays up until the next answer comes, so the list doesn't blink between
 * letters.
 */
class LiveSearch(
    private val loader: suspend (String, CachePolicy) -> SearchMatches,
) {
    private val lock = Any()

    /** Drops the answer to a search that another has replaced. */
    private val loads = PendingLoads<String, SearchMatches>()

    private val _state = MutableStateFlow(SearchSnapshot())
    val state: StateFlow<SearchSnapshot> = _state.asStateFlow()

    /**
     * Searches for what's in the box, in a coroutine that the next letter cancels. What's already on the screen isn't
     * asked for again, as when the reader comes back to it from a result, unless the app's [generation]
     * ([FreshnessPolicy.generation]) has changed since: then what it found may be out of date.
     */
    suspend fun type(
        typed: String,
        generation: Int? = null,
    ) {
        val text = typed.trim()
        val policy: CachePolicy
        val isNewText: Boolean
        synchronized(lock) {
            if (text.isEmpty()) {
                // Nothing typed finds nothing, at once.
                loads.abandon()
                _state.value = SearchSnapshot()
                return
            }
            val isStale = loads.needsRefresh(generation)
            val shown = _state.value
            isNewText = text != shown.text
            if (!isStale && !isNewText && shown.matches != null && shown.error == null) {
                // Back to what's on the screen before the answer to another search came: that one isn't wanted now.
                loads.abandon()
                _state.value = shown.copy(isLoading = false)
                return
            }
            policy = if (isStale) CachePolicy.NETWORK_ONLY else CachePolicy.CACHE_FIRST
        }
        search(text, policy, generation, afterPause = isNewText)
    }

    /** Asks again for what's in the box: to retry after a failure, or for what has changed since. */
    suspend fun reload(typed: String) {
        val text = typed.trim()
        if (text.isNotEmpty()) search(text, CachePolicy.NETWORK_ONLY)
    }

    private suspend fun search(
        text: String,
        policy: CachePolicy,
        generation: Int? = null,
        afterPause: Boolean = false,
    ) {
        val id =
            synchronized(lock) {
                _state.value = _state.value.copy(isLoading = true, error = null)
                loads.begin(replacing = true, generation = generation)
            }

        var cancelledError: CancellationException? = null
        val result =
            try {
                if (afterPause) delay(TYPING_PAUSE)
                val matches = loader(text, policy)
                currentCoroutineContext().ensureActive()
                Result.success(matches)
            } catch (ce: CancellationException) {
                cancelledError = ce
                Result.failure(ce)
            } catch (t: Throwable) {
                Result.failure(t)
            }

        synchronized(lock) {
            val published = loads.finish(id, text, result, isCancelled = cancelledError != null)
            val shown = _state.value
            _state.value =
                if (published == null) {
                    shown.copy(isLoading = loads.isLoading)
                } else {
                    published.second.fold(
                        onSuccess = { SearchSnapshot(text = text, matches = it) },
                        onFailure = {
                            // What was found for other letters isn't what this was looking for.
                            SearchSnapshot(text = text, matches = shown.matches.takeIf { text == shown.text }, error = it)
                        },
                    )
                }
        }

        cancelledError?.let { throw it }
    }

    companion object {
        /** How long after the last letter it asks. */
        val TYPING_PAUSE = 300.milliseconds

        /** A search for the first few of each of [kinds]: the ones the device has a screen for. */
        fun of(
            client: HighForThisClient,
            kinds: Collection<SearchKind> = SearchKind.entries,
        ): LiveSearch =
            LiveSearch { text, policy ->
                SearchMatches.from(client.data(searchPreviewQuery(text, kinds), cachePolicy = policy).search)
            }
    }
}
