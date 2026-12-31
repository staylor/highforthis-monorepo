package com.highforthis.auto

import androidx.car.app.CarContext
import androidx.car.app.Screen
import androidx.car.app.model.Action
import androidx.car.app.model.Header
import androidx.car.app.model.ItemList
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import com.highforthis.core.R
import com.highforthis.core.model.Directions
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.PlaceTermKind
import com.highforthis.core.model.carPage

/**
 * The places of a neighborhood or a cuisine, or all of them, each of which opens driving directions. [shared] is what
 * they have in common, which their rows leave out.
 *
 * More places than the car's list has rows for go on in another of these screens, from [start]. The host closes an app
 * that shows a fifth list in a row, so the tabs, which are the first, leave room for [MAX_PAGES] of them.
 */
internal class CarPlacesScreen(
    carContext: CarContext,
    private val title: String,
    private val places: List<Establishment>,
    private val shared: PlaceTermKind?,
    private val start: Int = 0,
    private val page: Int = 1,
) : Screen(carContext) {
    override fun onGetTemplate(): Template {
        val shown = places.carPage(start, limit = carContext.listRowLimit())
        val list = ItemList.Builder()
        for (place in shown.items) {
            val row = Row.Builder().setTitle(place.title).addText(place.about())
            val navUri = Directions.drivingDirectionsUri(place.address, place.point?.latitude, place.point?.longitude)
            if (navUri != null) {
                row.setOnClickListener { carContext.openDirections(navUri, R.string.place_directions_unavailable) }
            }
            list.addItem(row.build())
        }
        val next = shown.next
        if (next != null && page < MAX_PAGES) {
            list.addItem(
                Row
                    .Builder()
                    .setTitle(carContext.getString(R.string.load_more))
                    .setBrowsable(true)
                    .setOnClickListener {
                        screenManager.push(CarPlacesScreen(carContext, title, places, shared, next, page + 1))
                    }.build(),
            )
        }
        return ListTemplate
            .Builder()
            .setHeader(
                Header
                    .Builder()
                    .setStartHeaderAction(Action.BACK)
                    .setTitle(title)
                    .build(),
            ).setSingleList(list.build())
            .build()
    }

    /** What the place is, and where: "Restaurant · Pizza" in a neighborhood's list, "Restaurant · Bushwick" in a cuisine's. */
    private fun Establishment.about(): String =
        (
            listOf(carContext.getString(if (isBar) R.string.bar else R.string.restaurant)) +
                PlaceTermKind.entries.filter { it != shared }.mapNotNull { term(it)?.name }
        ).joinToString(" · ")

    companion object {
        private const val MAX_PAGES = 3
    }
}
