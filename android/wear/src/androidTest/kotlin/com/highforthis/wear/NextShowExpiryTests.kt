package com.highforthis.wear

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.wear.watchface.complications.data.TimeRange
import com.highforthis.core.model.NextShowSnapshot
import com.highforthis.wear.nextshow.complicationValidity
import com.highforthis.wear.nextshow.expiresAt
import java.time.Instant
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class NextShowExpiryTests {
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
}
