package com.highforthis.auto

import androidx.activity.OnBackPressedCallback
import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.CarIcon
import androidx.car.app.model.ItemList
import androidx.car.app.model.Row
import androidx.car.app.model.SearchTemplate
import androidx.lifecycle.lifecycleScope
import com.highforthis.core.R
import com.highforthis.core.api.PlacesState
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceTermKind
import com.highforthis.core.model.carBuckets
import com.highforthis.core.model.carPage
import com.highforthis.core.model.matching
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Long enough for a slow car to draw a frame. With less than a frame, it skips the loading list and keeps its scroll position. */
private const val TURN_MS = 100L

/**
 * Search within a neighborhood, a cuisine, or all places. Every result is also reachable without typing.
 * SearchTemplate permits result changes as refreshes even on hosts that count a changed ListTemplate as a step.
 * Ranges, Load More and Back therefore stay on this one screen, without pushing another template.
 */
internal class CarPlacesScreen(
    carContext: CarContext,
    private val title: String,
    private val feed: PlacesState,
    private val shared: PlaceTermKind?,
    private val filters: PlaceFilters,
) : Screen(carContext) {
    private class Page(
        val title: String,
        val places: List<Establishment>,
        val start: Int = 0,
    )

    private var source = feed.data
    private var error = feed.error
    private var query = ""
    private var page = firstPage()
    private var isTurning = false
    private var turn: Job? = null
    private val previous = ArrayDeque<Page>()

    /** What the places serve, by emoji, each drawn once. */
    private val pictures = mutableMapOf<String, CarIcon>()
    private val back =
        object : OnBackPressedCallback(false) {
            override fun handleOnBackPressed() {
                show(previous.removeLast())
                isEnabled = previous.isNotEmpty()
            }
        }

    init {
        carContext.onBackPressedDispatcher.addCallback(this, back)
        lifecycleScope.launch {
            feed.state.collect { snapshot ->
                val errorChanged = error != snapshot.visibleError
                error = snapshot.visibleError
                if (source != snapshot.data) {
                    source = snapshot.data
                    restart()
                } else if (errorChanged) {
                    invalidate()
                }
            }
        }
    }

    private fun firstPage(): Page {
        val places = source.orEmpty().matching(filters)
        val text = query.trim()
        return Page(title, if (text.isEmpty()) places else places.filter { it.title.contains(text, ignoreCase = true) })
    }

    private fun restart() {
        val first = firstPage()
        if (previous.isEmpty() && first.places == page.places) {
            // Another letter often leaves the same results, which shouldn't blink.
            invalidate()
            return
        }
        previous.clear()
        back.isEnabled = false
        show(first)
    }

    /**
     * Opens a page at its first row. The car keeps its scroll position when only the rows change, so it draws the list as
     * loading in between.
     */
    private fun show(next: Page) {
        page = next
        isTurning = true
        invalidate()
    }

    private val search =
        object : SearchTemplate.SearchCallback {
            override fun onSearchTextChanged(searchText: String) {
                if (searchText == query) return
                query = searchText
                restart()
            }

            override fun onSearchSubmitted(searchText: String) = onSearchTextChanged(searchText)
        }

    override fun onGetTemplate(): SearchTemplate {
        if (isTurning) {
            if (turn?.isActive != true) {
                turn =
                    lifecycleScope.launch {
                        delay(TURN_MS)
                        isTurning = false
                        invalidate()
                    }
            }
            return template().setLoading(true).build()
        }
        val current = page
        val failure = error
        // The last row is Try Again after a failed refresh, which keeps the places from before.
        val limit = carContext.listRowLimit() - if (failure == null) 0 else 1
        val list = ItemList.Builder().setNoItemsMessage(carContext.getString(R.string.no_matching_places))
        val buckets =
            if (current.start == 0 && query.isBlank()) {
                current.places.carBuckets(limit, carContext.resources.configuration.locales[0])
            } else {
                emptyList()
            }
        for (bucket in buckets) {
            val count = bucket.places.size
            list.addItem(
                Row
                    .Builder()
                    .setTitle(bucket.label)
                    .addText(carContext.resources.getQuantityString(R.plurals.place_count, count, count))
                    .setBrowsable(true)
                    .setOnClickListener { advance(current, Page(bucket.label, bucket.places)) }
                    .build(),
            )
        }
        if (buckets.isEmpty()) {
            val shown = current.places.carPage(current.start, limit)
            for (place in shown.items) {
                val row =
                    Row
                        .Builder()
                        .setTitle(place.title)
                        .addText(place.about())
                        .setImage(pictures.getOrPut(place.emoji) { carContext.emojiIcon(place.emoji) }, Row.IMAGE_TYPE_SMALL)
                place.drivingDirectionsUri?.let { uri ->
                    row.setOnClickListener {
                        // The host can deliver a tap on the old row while it's replacing the results.
                        if (isCurrent(current)) carContext.openDirections(uri, R.string.place_directions_unavailable)
                    }
                }
                list.addItem(row.build())
            }
            shown.next?.let { next ->
                list.addItem(
                    Row
                        .Builder()
                        .setTitle(carContext.getString(R.string.load_more))
                        .setBrowsable(true)
                        .setOnClickListener { advance(current, Page(current.title, current.places, next)) }
                        .build(),
                )
            }
        }
        if (failure != null) {
            list.addItem(carContext.tryAgainRow(failure) { lifecycleScope.launch { feed.load(Unfiltered, refresh = true) } })
        }
        return template().setItemList(list.build()).build()
    }

    private fun template(): SearchTemplate.Builder =
        SearchTemplate
            .Builder(search)
            .setHeaderAction(Action.BACK)
            .setShowKeyboardByDefault(false)
            .setSearchHint(page.title)
            .setInitialSearchText(query)

    private fun isCurrent(current: Page): Boolean = current === page && source == feed.data && screenManager.top === this

    private fun advance(
        current: Page,
        next: Page,
    ) {
        if (!isCurrent(current)) return
        previous.addLast(current)
        back.isEnabled = true
        show(next)
    }

    private fun Establishment.about(): String =
        (
            listOf(carContext.getString(if (isBar) R.string.bar else R.string.restaurant)) +
                PlaceTermKind.entries.filter { it != shared }.mapNotNull { term(it)?.name }
        ).joinToString(" · ")
}
