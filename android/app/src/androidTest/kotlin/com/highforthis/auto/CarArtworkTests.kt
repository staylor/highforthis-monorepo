package com.highforthis.auto

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import androidx.car.app.OnDoneCallback
import androidx.car.app.ScreenManager
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.TabTemplate
import androidx.car.app.testing.TestAppManager
import androidx.car.app.testing.TestCarContext
import androidx.core.graphics.ColorUtils
import androidx.core.graphics.createBitmap
import androidx.core.graphics.get
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.highforthis.core.api.HighForThisClient
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.ArtworkTemplate
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CarArtworkTests {
    private val artwork = ArtworkTemplate("https://fixtures.highforthis.test/{w}x{h}.jpg", 640, 640)
    private val picture = Bitmap.createBitmap(8, 8, Bitmap.Config.ARGB_8888)

    private fun car(): TestCarContext = TestCarContext.createCarContext(ApplicationProvider.getApplicationContext())

    private fun clientWithArtwork(): HighForThisClient {
        val okHttp =
            HighForThisClient
                .defaultOkHttpClient()
                .newBuilder()
                .addInterceptor { chain ->
                    val body = Buffer().also { chain.request().body?.writeTo(it) }.readUtf8()
                    val json =
                        when {
                            "\"operationName\":\"Shows\"" in body -> {
                                """
                                {"data":{"__typename":"Query","shows":{"__typename":"ShowConnection","edges":[
                                {"__typename":"ShowEdge","node":{"__typename":"Show","id":"s1","title":"Evening Set 1",
                                "schedule":{"__typename":"ShowSchedule","localDate":"2026-11-05"},
                                "artists":[{"__typename":"Artist","id":"a1","name":"Band A","appleMusic":{"__typename":"AppleMusicData","artwork":{"__typename":"AppleMusicArtwork","url":"https://fixtures.highforthis.test/a/{w}x{h}.jpg","width":640,"height":640}}}],
                                "venue":{"__typename":"Venue","id":"v1","name":"Hall","address":"1 Main St","city":"NYC","state":"NY"}}},
                                {"__typename":"ShowEdge","node":{"__typename":"Show","id":"s2","title":"Evening Set 2",
                                "schedule":{"__typename":"ShowSchedule","localDate":"2026-11-05"},
                                "artists":[{"__typename":"Artist","id":"a2","name":"Band B","appleMusic":{"__typename":"AppleMusicData","artwork":{"__typename":"AppleMusicArtwork","url":"https://fixtures.highforthis.test/b/{w}x{h}.jpg","width":640,"height":640}}}],
                                "venue":{"__typename":"Venue","id":"v1","name":"Hall","address":"1 Main St","city":"NYC","state":"NY"}}}
                                ],"pageInfo":{"__typename":"PageInfo","endCursor":null,"hasNextPage":false}}}}
                                """.trimIndent()
                            }

                            "\"operationName\":\"Podcasts\"" in body -> {
                                """{"data":{"__typename":"Query","podcasts":{"__typename":"PodcastConnection","edges":[],"pageInfo":{"__typename":"PageInfo","endCursor":null,"hasNextPage":false}}}}"""
                            }

                            else -> {
                                """{"data":{"__typename":"Query","establishments":{"__typename":"EstablishmentConnection","edges":[],"pageInfo":{"__typename":"PageInfo","endCursor":null,"hasNextPage":false}}}}"""
                            }
                        }
                    Response
                        .Builder()
                        .request(chain.request())
                        .protocol(Protocol.HTTP_1_1)
                        .code(200)
                        .message("OK")
                        .body(json.toResponseBody("application/json".toMediaType()))
                        .build()
                }.build()
        return HighForThisClient.create(serverUrl = "https://fixtures.highforthis.test/graphql", okHttpClient = okHttp)
    }

    /** How many times the host has been given the screen, once the lists' own loading has stopped adding to it. */
    private suspend fun TestAppManager.redrawsOnceQuiet(): Int =
        withTimeout(10_000) {
            var redraws = templatesReturned.size
            while (true) {
                delay(QUIET_MS)
                if (templatesReturned.size == redraws) break
                redraws = templatesReturned.size
            }
            redraws
        }

    @Test
    fun anArtistsPictureLoadsOnceForEveryRow() =
        runBlocking(Dispatchers.Main) {
            val fetched = mutableListOf<String>()
            val answer = CompletableDeferred<Bitmap?>()
            val pictures =
                CarArtwork(car()) { url ->
                    fetched += url
                    answer.await()
                }

            val friday = async { pictures.load(artwork) }
            yield()
            assertFalse(pictures.load(artwork.copy()))
            assertEquals(pictures.placeholder, pictures.icon(artwork))
            answer.complete(picture)
            assertTrue(friday.await())

            assertNotEquals(pictures.placeholder, pictures.icon(artwork))
            // Any two pictures are equal to the car library, so only the same one says it was kept.
            assertSame(pictures.icon(artwork), pictures.icon(artwork.copy()))
            assertFalse(pictures.load(artwork))
            assertEquals(1, fetched.size)
        }

    @Test
    fun aPictureThatFailsIsTriedAgain() =
        runBlocking(Dispatchers.Main) {
            val answers = mutableListOf(null, picture)
            val pictures = CarArtwork(car()) { answers.removeAt(0) }

            assertFalse(pictures.load(artwork))
            assertEquals(pictures.placeholder, pictures.icon(artwork))
            assertTrue(pictures.load(artwork))
            assertNotEquals(pictures.placeholder, pictures.icon(artwork))
            assertFalse(pictures.load(null))
            assertEquals(pictures.placeholder, pictures.icon(null))
        }

    @Test
    fun thePlaceholdersMicrophoneShowsOnLightAndDarkLists() =
        runBlocking(Dispatchers.Main) {
            val context = ApplicationProvider.getApplicationContext<Context>()
            val placeholder = checkNotNull(CarArtwork(car()).placeholder.icon?.loadDrawable(context))
            val size = 88
            placeholder.setBounds(0, 0, size, size)
            for (list in listOf(Color.WHITE, Color.BLACK)) {
                val drawn = createBitmap(size, size)
                Canvas(drawn).run {
                    drawColor(list)
                    placeholder.draw(this)
                }
                // The microphone's head is over the middle, and the circle shows beside it.
                val microphone = drawn[size / 2, size * 2 / 5]
                val circle = drawn[size / 8, size / 2]
                assertTrue(ColorUtils.calculateContrast(microphone, circle) >= GRAPHIC_CONTRAST)
            }
        }

    @Test
    fun everyShowHasAPictureOrThePlaceholder() =
        runBlocking(Dispatchers.Main) {
            val car = car()
            car.lifecycleOwner.registry.currentState = Lifecycle.State.RESUMED
            try {
                val home = CarHomeScreen(car, UITestFixtures.client())
                car.getCarService(ScreenManager::class.java).push(home)

                fun shows() = checkNotNull((home.onGetTemplate() as TabTemplate).tabContents).template as ListTemplate
                withTimeout(10_000) {
                    while (shows().isLoading) delay(10)
                }
                val rows =
                    shows()
                        .sectionedLists
                        .flatMap { it.itemList.items }
                        .filterIsInstance<Row>()
                        .filter { it.title.toString().startsWith("Evening Set") }
                assertTrue(rows.isNotEmpty())
                // The fixtures' artists have no pictures.
                val placeholder = CarArtwork(car).placeholder
                assertTrue(rows.all { it.image == placeholder })
            } finally {
                car.lifecycleOwner.registry.currentState = Lifecycle.State.DESTROYED
            }
        }

    @Test
    fun picturesThatArriveTogetherRedrawTheShowsOnce() =
        runBlocking(Dispatchers.Main) {
            val car = car()
            car.lifecycleOwner.registry.currentState = Lifecycle.State.RESUMED
            try {
                val gates = mutableMapOf<String, CompletableDeferred<Bitmap?>>()
                val artwork = CarArtwork(car) { url -> gates.getOrPut(url) { CompletableDeferred() }.await() }
                val home = CarHomeScreen(car, clientWithArtwork(), artwork = artwork, artworkBatchDelayMs = BATCH_MS)
                car.getCarService(ScreenManager::class.java).push(home)
                val host = car.getCarService(TestAppManager::class.java)

                fun shows() = checkNotNull((home.onGetTemplate() as TabTemplate).tabContents).template as ListTemplate

                withTimeout(10_000) {
                    while (shows().isLoading) delay(10)
                }
                withTimeout(5_000) {
                    while (gates.size < 2) delay(10)
                }
                val before = host.redrawsOnceQuiet()

                // Both arrive before the host is given the list again, and then it's given it once.
                gates.values.forEach { it.complete(picture) }
                assertEquals(before, host.templatesReturned.size)
                withTimeout(5_000) {
                    while (host.templatesReturned.size == before) delay(5)
                }
                delay(QUIET_MS)
                assertEquals(before + 1, host.templatesReturned.size)
                val rows =
                    shows()
                        .sectionedLists
                        .flatMap { it.itemList.items }
                        .filterIsInstance<Row>()
                assertEquals(2, rows.size)
                assertTrue(rows.none { it.image == artwork.placeholder })
            } finally {
                car.lifecycleOwner.registry.currentState = Lifecycle.State.DESTROYED
            }
        }

    @Test
    fun aPictureForAnotherTabWaitsAndAFailedOneIsTriedAgainOnReturn() =
        runBlocking(Dispatchers.Main) {
            val car = car()
            car.lifecycleOwner.registry.currentState = Lifecycle.State.RESUMED
            try {
                val gate = CompletableDeferred<Bitmap?>()
                val fetched = mutableListOf<String>()
                val artwork =
                    CarArtwork(car) { url ->
                        fetched += url
                        if ("/b/" in url) null else gate.await()
                    }
                val home = CarHomeScreen(car, clientWithArtwork(), artwork = artwork, artworkBatchDelayMs = BATCH_MS)
                car.getCarService(ScreenManager::class.java).push(home)
                val host = car.getCarService(TestAppManager::class.java)

                fun template() = home.onGetTemplate() as TabTemplate

                fun shows() = checkNotNull(template().tabContents).template as ListTemplate

                withTimeout(10_000) {
                    while (shows().isLoading) delay(10)
                }
                withTimeout(5_000) {
                    while (fetched.size < 2) delay(10)
                }
                // The host can ask for the same template repeatedly while other feeds change.
                repeat(3) { shows() }
                assertEquals(1, fetched.count { "/b/" in it })

                // Switch away to Podcast before Band A finishes: its picture mustn't redraw that tab.
                val done = object : OnDoneCallback {}
                template().tabCallbackDelegate.sendTabSelected("podcast", done)
                assertEquals("podcast", template().activeTabContentId)
                val before = host.redrawsOnceQuiet()
                gate.complete(picture)
                delay(QUIET_MS)
                assertEquals(before, host.templatesReturned.size)

                // Returning to Shows renders Band A's cached picture without re-fetching it,
                // and retries Band B's failed picture once.
                template().tabCallbackDelegate.sendTabSelected("shows", done)
                val rows =
                    shows()
                        .sectionedLists
                        .flatMap { it.itemList.items }
                        .filterIsInstance<Row>()
                assertEquals(2, rows.size)
                assertNotEquals(artwork.placeholder, rows[0].image)
                assertEquals(artwork.placeholder, rows[1].image)
                withTimeout(5_000) {
                    while (fetched.count { "/b/" in it } < 2) delay(10)
                }
                repeat(3) { shows() }
                assertEquals(2, fetched.count { "/b/" in it })
                assertEquals(1, fetched.count { "/a/" in it })
            } finally {
                car.lifecycleOwner.registry.currentState = Lifecycle.State.DESTROYED
            }
        }

    private companion object {
        /** How long the screens under test wait for more pictures before giving the host the list. */
        const val BATCH_MS = 40L

        /** Several of those waits: long enough for a redraw that was coming to have come. */
        const val QUIET_MS = 200L

        /** The least contrast that WCAG asks of a picture's parts that are needed to make it out. */
        const val GRAPHIC_CONTRAST = 3.0
    }
}
