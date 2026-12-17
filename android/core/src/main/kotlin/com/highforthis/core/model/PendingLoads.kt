package com.highforthis.core.model

import kotlinx.coroutines.CancellationException

/**
 * Tracks overlapping in-flight requests so an older response can never overwrite a newer one,
 * while ensuring a cancelled refresh does not discard a still-valid earlier load.
 */
class PendingLoads<Request, Value> {
    private data class Load(
        val id: Int,
        val generation: Int?,
    )

    private var nextId = 0
    private val pending = mutableListOf<Load>()
    private var completed: Pair<Request, Result<Value>>? = null
    private var settledGeneration: Int? = null

    val isLoading: Boolean
        get() = pending.isNotEmpty()

    private val currentGeneration: Int?
        get() = pending.lastOrNull()?.generation ?: settledGeneration

    fun needsRefresh(generation: Int?): Boolean {
        if (generation == null) return false
        // The first observed generation establishes a baseline for untagged loads.
        if (settledGeneration == null) settledGeneration = generation
        return generation != currentGeneration
    }

    fun begin(
        replacing: Boolean,
        generation: Int? = null,
    ): Int {
        nextId += 1
        val load = Load(nextId, generation ?: currentGeneration)
        if (replacing) {
            pending.clear()
            completed = null
        }
        pending.add(load)
        return nextId
    }

    fun finish(
        id: Int,
        request: Request,
        result: Result<Value>,
        isCancelled: Boolean = false,
    ): Pair<Request, Result<Value>>? {
        val index = pending.indexOfFirst { it.id == id }
        if (index < 0) return null

        val failure = result.exceptionOrNull()
        if (isCancelled || failure is CancellationException) {
            pending.removeAt(index)
        } else {
            settledGeneration = pending[index].generation ?: settledGeneration
            completed = request to result
            pending.subList(0, index + 1).clear()
        }

        if (pending.isNotEmpty()) return null
        val published = completed
        completed = null
        return published
    }

    /** Drops the answers to what's loading, and keeps the generation of what has loaded. */
    fun abandon() {
        pending.clear()
        completed = null
    }
}
