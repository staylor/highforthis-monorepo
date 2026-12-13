package com.highforthis.core.model

import kotlinx.coroutines.CancellationException

/**
 * Tracks overlapping in-flight requests so an older response can never overwrite a newer one,
 * while ensuring a cancelled refresh does not discard a still-valid earlier load.
 */
class PendingLoads<Request, Value> {
    private var nextId = 0
    private val pending = mutableListOf<Int>()
    private var completed: Pair<Request, Result<Value>>? = null

    val isLoading: Boolean
        get() = pending.isNotEmpty()

    fun begin(replacing: Boolean): Int {
        nextId += 1
        if (replacing) {
            pending.clear()
            completed = null
        }
        pending.add(nextId)
        return nextId
    }

    fun finish(
        id: Int,
        request: Request,
        result: Result<Value>,
        isCancelled: Boolean = false,
    ): Pair<Request, Result<Value>>? {
        val index = pending.indexOf(id)
        if (index < 0) return null

        val failure = result.exceptionOrNull()
        if (isCancelled || failure is CancellationException) {
            pending.removeAt(index)
        } else {
            completed = request to result
            pending.subList(0, index + 1).clear()
        }

        if (pending.isNotEmpty()) return null
        val published = completed
        completed = null
        return published
    }

    fun reset() {
        pending.clear()
        completed = null
    }
}
