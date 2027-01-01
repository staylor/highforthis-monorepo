package com.highforthis.core

import com.highforthis.core.api.CachePolicy
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.api.allPlaces
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.Establishment
import com.highforthis.core.model.MapBounds
import com.highforthis.core.model.MapCamera
import com.highforthis.core.model.MapPoint
import com.highforthis.core.model.PaginationException
import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceKind
import com.highforthis.core.model.PlaceTerm
import com.highforthis.core.model.PlaceTermKind
import com.highforthis.core.model.byNeighborhood
import com.highforthis.core.model.carBuckets
import com.highforthis.core.model.carPage
import com.highforthis.core.model.carTerms
import com.highforthis.core.model.choices
import com.highforthis.core.model.matching
import com.highforthis.core.model.ofKind
import com.highforthis.core.model.termCounts
import java.util.Locale
import kotlin.math.pow
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlacesTests {
    private val pizza = PlaceTerm("pizza", "Pizza")
    private val thai = PlaceTerm("thai", "Thai")
    private val ethiopian = PlaceTerm("ethiopian", "Éthiopienne")
    private val bushwick = PlaceTerm("bushwick", "Bushwick")
    private val williamsburg = PlaceTerm("williamsburg", "Williamsburg")

    private fun place(
        id: String,
        cuisine: PlaceTerm? = null,
        neighborhood: PlaceTerm? = null,
        isBar: Boolean = false,
    ) = Establishment(id = id, slug = id, title = id, isBar = isBar, cuisine = cuisine, neighborhood = neighborhood)

    private val places =
        listOf(
            place("a", pizza, williamsburg),
            place("b", pizza, bushwick),
            place("c", thai, williamsburg),
            place("d", ethiopian),
            place("e", neighborhood = williamsburg, isBar = true),
            place("f", isBar = true),
        )

    private fun ids(places: List<Establishment>) = places.map { it.id }

    @Test
    fun kindsAreTheRestaurantsTheBarsAndBoth() {
        assertEquals(places, places.ofKind(PlaceKind.ALL))
        assertEquals(listOf("a", "b", "c", "d"), ids(places.ofKind(PlaceKind.EATS)))
        assertEquals(listOf("e", "f"), ids(places.ofKind(PlaceKind.DRINKS)))
    }

    @Test
    fun aPlacesEmojiIsItsCuisinesABarsOrAPlate() {
        assertEquals(listOf("🍕", "🍕", "🍜", "🫓", "🍸", "🍸"), places.map { it.emoji })
        assertEquals("🍽️", place("g").emoji)
        assertEquals("🍽️", place("i", PlaceTerm("new-one", "New One")).emoji)
        assertEquals("🍸", place("h", pizza, isBar = true).emoji)
    }

    @Test
    fun aCarListsTheBusiestNeighborhoodsAndThenTheCuisinesItHasRoomFor() {
        val all = places.carTerms(limit = 100, locale = Locale.US)
        assertEquals(listOf("Williamsburg" to 3, "Bushwick" to 1), all.neighborhoods.map { it.term.name to it.count })
        assertEquals(listOf("Pizza", "Éthiopienne", "Thai"), all.cuisines.map { it.term.name })
        val some = places.carTerms(limit = 3, locale = Locale.US)
        assertEquals(listOf(williamsburg, bushwick), some.neighborhoods.map { it.term })
        assertEquals(listOf(pizza), some.cuisines.map { it.term })
        val few = places.carTerms(limit = 1, locale = Locale.US)
        assertEquals(listOf(williamsburg), few.neighborhoods.map { it.term })
        assertTrue(few.cuisines.isEmpty())
    }

    @Test
    fun aCarsPagesHaveEveryPlaceOnce() {
        assertEquals(listOf("a", "b", "c", "d", "e", "f"), ids(places.carPage(0, limit = 6).items))
        assertNull(places.carPage(0, limit = 6).next)
        var start: Int? = 0
        val pages = mutableListOf<List<String>>()
        while (start != null) {
            val page = places.carPage(start, limit = 3)
            pages += ids(page.items)
            start = page.next
        }
        assertEquals(listOf(listOf("a", "b"), listOf("c", "d"), listOf("e", "f")), pages)
        assertTrue(emptyList<Establishment>().carPage(0, limit = 6).items.isEmpty())
    }

    @Test
    fun carDirectionsPreferAStreetButNeverRouteToJustTheCity() {
        val local = place("pizza").copy(address = "Brooklyn, NY")
        assertNull(local.drivingDirectionsUri)
        val pinned = local.copy(point = MapPoint(40.695, -73.92))
        assertEquals("geo:40.695,-73.92", pinned.drivingDirectionsUri)
        val addressed = pinned.copy(address = "1 Main St\nBrooklyn, NY", hasStreetAddress = true)
        assertEquals("geo:0,0?q=1%20Main%20St%2C%20Brooklyn%2C%20NY", addressed.drivingDirectionsUri)
    }

    @Test
    fun aLongPlaceListSplitsIntoRangesThatReachEveryPlace() {
        val titles =
            listOf(
                "Ace",
                "Al's",
                "Artichoke",
                "Bar",
                "Bistro",
                "Cafe",
                "Carbone",
                "Diner",
                "Eatery",
                "Forge",
                "Grove",
                "House",
                "Inn",
                "Joe's",
                "Joe's Pizza",
                "Kitchen",
                "Lounge",
            )
        val seventeen = titles.map { Establishment(id = it, slug = it.lowercase(), title = it, isBar = false) }
        // Sixteen places still fit flat across three 6-row screens.
        assertTrue(seventeen.take(16).carBuckets(limit = 6, locale = Locale.US).isEmpty())

        val buckets = seventeen.carBuckets(limit = 6, locale = Locale.US)
        assertEquals(3, buckets.size)
        assertEquals(titles, buckets.flatMap { it.places }.map { it.title })
        assertEquals(listOf("A–Caf", "Car–H", "I–L"), buckets.map { it.label })

        // Shared prefix across a bucket boundary advances past spaces so the two sides stay distinct.
        val sharedPrefix =
            listOf(
                "Joe's",
                "Joe's",
                "Joe's",
                "Joe's",
                "Joe's",
                "Joe's",
                "Joe's Pizza",
                "Joe's Pizza",
                "Joe's Pizza",
                "Joe's Pizza",
                "Joe's Pizza",
                "Joe's Pizza",
            ).mapIndexed { i, title -> Establishment(id = "j$i", slug = "j$i", title = title, isBar = false) }
        val splitPrefix = (sharedPrefix + List(6) { place("Z") }).carBuckets(limit = 6, locale = Locale.US)
        assertEquals(listOf("J–Joe's", "Joe's P–J", "Z"), splitPrefix.map { it.label })

        fun reach(
            list: List<Establishment>,
            limit: Int,
        ): List<String> {
            val grouped = list.carBuckets(limit, Locale.US)
            if (grouped.isNotEmpty()) {
                assertTrue(grouped.size <= limit)
                return grouped.flatMap { reach(it.places, limit) }
            }
            val found = mutableListOf<String>()
            var start = 0
            while (true) {
                val shown = list.carPage(start, limit)
                assertTrue(shown.items.size + (if (shown.next != null) 1 else 0) <= limit)
                found += ids(shown.items)
                start = shown.next ?: break
            }
            return found
        }

        for (count in listOf(16, 17, 200, 216, 217, 250, 1300)) {
            val many = (1..count).map { place("Place $it") }
            assertEquals(ids(many), reach(many, limit = 6))
        }
    }

    @Test
    fun filtersNarrowTogether() {
        assertEquals(places, places.matching(PlaceFilters()))
        assertEquals(listOf("a", "b"), ids(places.matching(PlaceFilters(cuisine = "pizza"))))
        assertEquals(listOf("a"), ids(places.matching(PlaceFilters("pizza", "williamsburg"))))
        assertTrue(places.matching(PlaceFilters("thai", "bushwick")).isEmpty())
    }

    @Test
    fun filtersThatNoPlaceHasAreForgotten() {
        assertEquals(PlaceFilters("thai", "bushwick"), PlaceFilters("thai", "bushwick").knownIn(places))
        assertEquals(PlaceFilters(neighborhood = "bushwick"), PlaceFilters("nope", "bushwick").knownIn(places))
        // The bars have no cuisines
        assertTrue(PlaceFilters(cuisine = "thai").knownIn(places.ofKind(PlaceKind.DRINKS)).isEmpty)
    }

    @Test
    fun termsAreCountedMostFirstAndThenByName() {
        val counts = places.termCounts(PlaceTermKind.CUISINE, Locale.FRANCE).map { it.term.slug to it.count }
        // É is an E, not something after Z
        assertEquals(listOf("pizza" to 2, "ethiopian" to 1, "thai" to 1), counts)
        assertTrue(places.ofKind(PlaceKind.DRINKS).termCounts(PlaceTermKind.CUISINE, Locale.US).isEmpty())
    }

    @Test
    fun aMenuOffersWhatTheOtherOneLeavesAndWhatIsPicked() {
        fun cuisines(filters: PlaceFilters) = places.choices(PlaceTermKind.CUISINE, filters, Locale.US).map { it.slug }
        assertEquals(listOf("ethiopian", "pizza", "thai"), cuisines(PlaceFilters()))
        assertEquals(listOf("ethiopian", "pizza", "thai"), cuisines(PlaceFilters(cuisine = "pizza")))
        assertEquals(listOf("pizza"), cuisines(PlaceFilters(neighborhood = "bushwick")))
        assertEquals(listOf("pizza", "thai"), cuisines(PlaceFilters("thai", "bushwick")))
    }

    @Test
    fun neighborhoodsAreByNameWithTheRestLast() {
        val groups = places.byNeighborhood(Locale.US)
        assertEquals(listOf("Bushwick", "Williamsburg", null), groups.map { it.neighborhood?.name })
        assertEquals(listOf("b"), ids(groups[0].places))
        assertEquals(listOf("a", "c", "e"), ids(groups[1].places))
        assertEquals(listOf("d", "f"), ids(groups[2].places))
    }

    @Test
    fun coordinatesNeedBothHalvesAndToBeOnEarth() {
        assertEquals(MapPoint(40.7, -73.9), MapPoint.of(40.7, -73.9))
        assertNull(MapPoint.of(40.7, null))
        assertNull(MapPoint.of(140.7, -73.9))
    }

    @Test
    fun onlyAMovableMapCanLeaveADistantPlaceOutOfView() {
        val city = listOf(MapPoint(40.70, -73.95), MapPoint(40.75, -73.98), MapPoint(40.72, -73.90))
        val losAngeles = MapPoint(34.05, -118.25)
        val expected = MapBounds(west = -73.98, south = 40.70, east = -73.90, north = 40.75)
        assertEquals(expected, MapBounds.around(listOf(losAngeles) + city))
        assertNull(MapBounds.around(emptyList()))
        assertEquals(expected.copy(west = -118.25, south = 34.05), MapBounds.enclosing(listOf(losAngeles) + city))
        assertNull(MapBounds.enclosing(emptyList()))
    }

    @Test
    fun aMapShowsAllOfItsBounds() {
        val bounds = MapBounds(west = -73.98, south = 40.70, east = -73.90, north = 40.75)
        for ((width, height) in listOf(328.0 to 320.0, 1000.0 to 400.0, 40.0 to 40.0)) {
            val camera = MapCamera.showing(bounds, width, height)
            assertTrue(camera.zoom in 0.0..13.0)
            assertEquals(-73.94, camera.center.longitude, 1e-9)
            // It's lower than the middle, to leave room for the credits
            assertTrue(camera.center.latitude < 40.725)
            if (width > 88) {
                val drawn = (bounds.east - bounds.west) / 360 * 512 * 2.0.pow(camera.zoom)
                assertTrue("$drawn dp of $width", drawn <= width - 88 + 1e-6)
            }
        }
        val single = MapBounds(west = -73.98, south = 40.70, east = -73.98, north = 40.70)
        assertEquals(13.0, MapCamera.showing(single, 328.0, 320.0).zoom, 0.0)
        assertEquals(15.0, MapCamera.showing(single, 280.0, 280.0, maxZoom = 15.0).zoom, 0.0)
        val poles = MapBounds(west = -180.0, south = -90.0, east = 180.0, north = 90.0)
        val polarCamera = MapCamera.showing(poles, 328.0, 320.0)
        assertTrue(polarCamera.center.latitude.isFinite() && polarCamera.zoom.isFinite())
    }

    /** Answers each request for places with the next of [pages]. */
    private fun client(vararg pages: String): HighForThisClient {
        val remaining = ArrayDeque(pages.toList())
        val okHttp =
            OkHttpClient
                .Builder()
                .addInterceptor { chain ->
                    Response
                        .Builder()
                        .request(chain.request())
                        .protocol(Protocol.HTTP_1_1)
                        .code(200)
                        .message("OK")
                        .body(remaining.removeFirst().toResponseBody("application/json".toMediaType()))
                        .build()
                }.build()
        return HighForThisClient.create(serverUrl = "https://fixtures.highforthis.test/graphql", okHttpClient = okHttp)
    }

    private fun page(
        id: String,
        cursor: String?,
        hasNextPage: Boolean,
    ) = """
        {"data":{"__typename":"Query","establishments":{"__typename":"EstablishmentConnection","edges":[
        {"__typename":"EstablishmentEdge","node":{"__typename":"Establishment","id":"$id","address":" ","city":null,"streetAddress":null,
        "description":null,"slug":"$id","title":"$id","type":"BAR","website":null,"coordinates":null,"cuisine":null,
        "neighborhood":null}}],"pageInfo":{"__typename":"PageInfo","endCursor":${cursor?.let { "\"$it\"" }},
        "hasNextPage":$hasNextPage}}}}
        """.trimIndent()

    @Test
    fun everyPageIsLoadedAndEachPlaceKeptOnce() =
        runTest {
            val client = client(page("a", "1", true), page("a", "2", true), page("b", "3", false))
            assertEquals(listOf(place("a", isBar = true), place("b", isBar = true)), client.allPlaces(CachePolicy.NETWORK_ONLY))
        }

    @Test
    fun aRepeatedOrMissingCursorFails() =
        runTest {
            for (pages in listOf(arrayOf(page("a", "1", true), page("b", "1", true)), arrayOf(page("a", null, true)))) {
                val error = runCatching { client(*pages).allPlaces(CachePolicy.NETWORK_ONLY) }.exceptionOrNull()
                assertTrue("Expected PaginationException, got $error", error is PaginationException)
            }
        }

    @Test
    fun fixturesHaveMoreThanOnePage() =
        runTest {
            val loaded = UITestFixtures.client().allPlaces()
            assertEquals(6, loaded.size)
            assertEquals(1, loaded.count { it.point == null })
        }
}
