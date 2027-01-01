package com.highforthis.auto

import androidx.car.app.CarContext
import androidx.car.app.OnDoneCallback
import androidx.car.app.ScreenManager
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.SearchTemplate
import androidx.car.app.model.TabTemplate
import androidx.car.app.testing.TestCarContext
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.highforthis.core.R
import com.highforthis.core.api.PlacesState
import com.highforthis.core.api.Unfiltered
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.MapPoint
import com.highforthis.core.model.PlaceFilters
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CarPlacesTests {
    private val done = object : OnDoneCallback {}

    private fun inCar(test: suspend (TestCarContext, ScreenManager) -> Unit) {
        runBlocking(Dispatchers.Main) {
            val car = TestCarContext.createCarContext(ApplicationProvider.getApplicationContext())
            car.lifecycleOwner.registry.currentState = Lifecycle.State.RESUMED
            try {
                withTimeout(10_000) { test(car, car.getCarService(ScreenManager::class.java)) }
            } finally {
                car.lifecycleOwner.registry.currentState = Lifecycle.State.DESTROYED
            }
        }
    }

    private fun Row.tap() = checkNotNull(onClickDelegate).sendClick(done)

    private fun SearchTemplate.rows() = checkNotNull(itemList).items.map { it as Row }

    /** The rows of the page, once the car has drawn it as loading. */
    private suspend fun CarPlacesScreen.rows(): List<Row> {
        while (onGetTemplate().isLoading) delay(10)
        return onGetTemplate().rows()
    }

    @Test
    fun aNeighborhoodOpensOnceAndNavigatesToItsPlace() =
        inCar { car, stack ->
            val home = CarHomeScreen(car, UITestFixtures.client())
            stack.push(home)

            fun tabs() = home.onGetTemplate() as TabTemplate
            tabs().tabCallbackDelegate.sendTabSelected("places", done)

            fun places() = checkNotNull(tabs().tabContents).template as ListTemplate
            while (places().isLoading) delay(10)
            val bushwick =
                places()
                    .sectionedLists
                    .flatMap { it.itemList.items }
                    .filterIsInstance<Row>()
                    .single { it.title.toString() == "Bushwick" }
            assertNull(bushwick.image)
            bushwick.tap()
            bushwick.tap()
            assertEquals(2, stack.stackSize)
            val list = stack.top.onGetTemplate() as SearchTemplate
            val slice = list.rows().single()
            assertEquals("Second Slice", slice.title.toString())
            assertNotNull(slice.image)
            slice.tap()
            val intent = car.startCarAppIntents.single()
            assertEquals(CarContext.ACTION_NAVIGATE, intent.action)
            assertEquals("geo:0,0?q=123%20Dinner%20Street%2C%20Brooklyn%2C%20NY%2011211", intent.dataString)

            stack.pop()
            places()
                .sectionedLists
                .last()
                .itemList.items
                .filterIsInstance<Row>()
                .first()
                .tap()
            val all = (stack.top.onGetTemplate() as SearchTemplate).rows()
            assertEquals(6, all.size)
            assertTrue(all.single { it.title.toString() == "Old Bar" }.onClickDelegate == null)
        }

    @Test
    fun rangesPagesAndSearchStayOnOneScreenAndRejectOldDirections() =
        inCar { car, stack ->
            var places =
                (1..217).map {
                    Establishment("$it", "place-$it", "Place " + it.toString().padStart(3, '0'), false, point = MapPoint(40.0, -73.0))
                }
            val feed = PlacesState { _, _ -> places }
            feed.load(Unfiltered)
            val screen = CarPlacesScreen(car, "Places", feed, null, PlaceFilters())
            stack.push(screen)

            suspend fun rows() = screen.rows()

            fun isLoading() = screen.onGetTemplate().isLoading
            assertFalse(isLoading())
            assertEquals(6, rows().size)
            rows().first().tap()
            assertTrue(isLoading())
            rows().first().tap()
            val more = rows().last()
            assertEquals(car.getString(R.string.load_more), more.title.toString())
            more.tap()
            more.tap()
            assertTrue(isLoading())
            assertEquals(listOf("Place 006", "Place 007"), rows().map { it.title.toString() })
            car.onBackPressedDispatcher.onBackPressed()
            assertTrue(isLoading())
            assertEquals("Place 001", rows().first().title.toString())
            screen.onGetTemplate().searchCallbackDelegate.sendSearchTextChanged("21", done)
            assertTrue(isLoading())
            assertEquals(6, rows().size)
            screen.onGetTemplate().searchCallbackDelegate.sendSearchTextChanged("217", done)
            assertEquals("Place 217", rows().single().title.toString())
            screen.onGetTemplate().searchCallbackDelegate.sendSearchTextChanged("e 217", done)
            assertFalse(isLoading())
            val old = rows().single()
            assertEquals("Place 217", old.title.toString())
            places = listOf(places.last().copy(point = MapPoint(41.0, -74.0)))
            feed.load(Unfiltered, refresh = true)
            old.tap()
            assertTrue(car.startCarAppIntents.isEmpty())
            rows().single().tap()
            assertEquals("geo:41.0,-74.0", car.startCarAppIntents.single().dataString)
            places = emptyList()
            feed.load(Unfiltered, refresh = true)
            assertTrue(rows().isEmpty())
            assertEquals(1, stack.stackSize)
        }

    @Test
    fun aFailedRefreshKeepsThePlacesAndCanTryAgain() =
        inCar { car, stack ->
            val places = (1..7).map { Establishment("$it", "place-$it", "Place $it", false) }
            var fails = false
            val feed = PlacesState { _, _ -> if (fails) throw IOException("Offline") else places }
            feed.load(Unfiltered)
            val screen = CarPlacesScreen(car, "Places", feed, null, PlaceFilters())
            stack.push(screen)

            suspend fun titles() = screen.rows().map { it.title.toString() }
            val loadMore = car.getString(R.string.load_more)
            val loaded = places.take(5).map { it.title } + loadMore
            assertEquals(loaded, titles())
            fails = true
            feed.load(Unfiltered, refresh = true)
            delay(10)
            assertEquals(places.take(4).map { it.title } + loadMore + car.getString(R.string.try_again), titles())
            fails = false
            screen
                .onGetTemplate()
                .rows()
                .last()
                .tap()
            while (titles() != loaded) delay(10)
        }
}
