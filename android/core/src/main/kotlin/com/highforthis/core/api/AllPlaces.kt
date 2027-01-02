package com.highforthis.core.api

import com.apollographql.apollo.api.Optional
import com.highforthis.api.PlacesQuery
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.PaginationException
import com.highforthis.core.model.QueryState

private const val PLACES_PAGE_SIZE = 200

/** Every place, which its screens filter themselves. */
typealias PlacesState = QueryState<Unfiltered, List<Establishment>>

fun placesState(client: HighForThisClient): PlacesState = QueryState { _, policy -> client.allPlaces(policy) }

/** Every page of the places, in the order of their names. */
suspend fun HighForThisClient.allPlaces(cachePolicy: CachePolicy = CachePolicy.CACHE_FIRST): List<Establishment> {
    val places = mutableListOf<Establishment>()
    val cursors = mutableSetOf<String>()
    var after: String? = null
    while (true) {
        val query = PlacesQuery(after = Optional.presentIfNotNull(after), first = PLACES_PAGE_SIZE)
        val page = data(query, cachePolicy = cachePolicy).establishments ?: missingData(query)
        page.edges.mapTo(places) { Establishment.from(it.node.place_establishment) }
        if (page.pageInfo.hasNextPage != true) return places.distinctBy { it.id }
        after = page.pageInfo.endCursor
        if (after.isNullOrEmpty() || !cursors.add(after)) throw PaginationException()
    }
}
