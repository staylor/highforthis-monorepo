package com.highforthis.wear

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.NextShowMemory
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.SharedPreferencesNextShowStorage
import com.highforthis.wear.nextshow.NextShowRepository
import java.time.LocalDate
import kotlin.time.Duration.Companion.seconds
import kotlin.time.measureTimedValue
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NextShowRepositoryTests {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val memory = NextShowMemory(SharedPreferencesNextShowStorage.from(context))

    @After
    fun tearDown() {
        memory.recordSuccess(null)
        UITestFixtures.configure(enabled = false)
    }

    @Test
    fun savedShowArrivesBeforeTheWatchStopsWaiting() {
        val tomorrow = LocalDate.now(ApiDates.NEW_YORK_ZONE).plusDays(1)
        val saved = NextShowSnapshot("id", "Evening Set", "Sample Hall", tomorrow.toString())
        memory.recordSuccess(saved)
        UITestFixtures.configure(enabled = true, scenario = UITestFixtures.SCENARIO_NO_ANSWER)

        val (outcome, waited) = measureTimedValue { runBlocking { NextShowRepository.load(context) } }

        assertTrue("A tile has ten seconds, and this took $waited", waited < 10.seconds)
        assertEquals(saved, outcome.show)
        assertFalse(outcome.loadedFromServer)
        assertEquals(1, memory.loadRecord().failures)
    }
}
