package com.highforthis.wear

import android.content.Context
import android.content.ContextWrapper
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.data.TimeRange
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import com.highforthis.core.R
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.NextShowMemory
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.core.model.SharedPreferencesNextShowStorage
import com.highforthis.wear.nextshow.NextShowComplicationService
import com.highforthis.wear.nextshow.complicationValidity
import com.highforthis.wear.nextshow.expiresAt
import java.time.Instant
import java.time.LocalDate
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NextShowExpiryTests {
    @After
    fun tearDown() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        NextShowMemory(SharedPreferencesNextShowStorage.from(context)).recordSuccess(null)
        UITestFixtures.configure(enabled = false)
    }

    @Test
    fun showExpiresAtTheEndOfItsNewYorkDateEvenAcrossTheClockChange() {
        val show = NextShowSnapshot("id", "Evening Set", "Sample Hall", "2026-11-01")
        val midnight = Instant.parse("2026-11-02T05:00:00Z")

        assertEquals(midnight, show.expiresAt)
        val validity = show.complicationValidity()
        assertTrue(midnight.minusMillis(1) in validity)
        assertFalse(midnight in validity)
        assertEquals(TimeRange.ALWAYS, null.complicationValidity())
    }

    @Test
    fun complicationOpensTheShowsOnceTheNextShowIsOver() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val tomorrow = LocalDate.now(ApiDates.NEW_YORK_ZONE).plusDays(1)
        val show = NextShowSnapshot("id", "Evening Set", "Sample Hall", tomorrow.toString())
        NextShowMemory(SharedPreferencesNextShowStorage.from(context)).recordSuccess(show)
        UITestFixtures.configure(enabled = true, scenario = UITestFixtures.SCENARIO_GRAPHQL_ERROR)
        val service = NextShowComplicationService()
        ContextWrapper::class.java
            .getDeclaredMethod("attachBaseContext", Context::class.java)
            .apply { isAccessible = true }
            .invoke(service, context)

        for (type in listOf(ComplicationType.SHORT_TEXT, ComplicationType.LONG_TEXT)) {
            val request = ComplicationRequest(1, type, immediateResponseRequired = false)
            val timeline = checkNotNull(runBlocking { service.onComplicationRequest(request) })

            assertEquals(show.complicationValidity(), timeline.defaultComplicationData.validTimeRange)
            val afterwards = timeline.timelineEntries.single()
            assertEquals(show.expiresAt, afterwards.validity.start)
            val words =
                when (val data = afterwards.complicationData) {
                    is ShortTextComplicationData -> data.text
                    is LongTextComplicationData -> data.text
                    else -> error("Unexpected $data")
                }.getTextAt(context.resources, afterwards.validity.start)
            val expected = if (type == ComplicationType.SHORT_TEXT) R.string.shows else R.string.open_shows
            assertEquals(context.getString(expected), words.toString())
        }
    }
}
