package com.highforthis.auto

import android.graphics.Bitmap
import androidx.car.app.ScreenManager
import androidx.car.app.model.ListTemplate
import androidx.car.app.model.Row
import androidx.car.app.model.TabTemplate
import androidx.car.app.testing.TestCarContext
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.ArtworkTemplate
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CarArtworkTests {
    private val artwork = ArtworkTemplate("https://fixtures.highforthis.test/{w}x{h}.jpg", 640, 640)
    private val picture = Bitmap.createBitmap(8, 8, Bitmap.Config.ARGB_8888)

    private fun car(): TestCarContext = TestCarContext.createCarContext(ApplicationProvider.getApplicationContext())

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
            assertEquals(pictures.icon(artwork), pictures.icon(artwork.copy()))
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
                assertTrue(rows.all { it.image != null })
            } finally {
                car.lifecycleOwner.registry.currentState = Lifecycle.State.DESTROYED
            }
        }
}
