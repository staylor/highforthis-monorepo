package com.highforthis.core

import com.highforthis.api.ShowStatsQuery
import com.highforthis.core.fixtures.UITestFixtures
import com.highforthis.core.model.StatsBoard
import com.highforthis.core.model.StatsEntity
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.model.StatsTotals
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class StatsTests {
    @Test
    fun competitionRankingHandlesTies() {
        assertEquals(
            listOf(1, 1, 3, 4, 4, 6),
            StatsBoard.ranks(listOf(20, 20, 18, 12, 12, 11)),
        )
    }

    @Test
    fun leaderCountStopsBeforeTieCrossingLimitWhilePreservingPodium() {
        val fixtureCounts = listOf(12, 10, 9, 9, 8, 7, 7, 6, 6, 5, 5, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 1, 1)
        assertEquals(19, StatsBoard.leaderCount(fixtureCounts, limit = 20))

        // <= limit: everyone leads
        assertEquals(5, StatsBoard.leaderCount(listOf(5, 4, 3, 2, 1), limit = 20))

        // Everyone tied: podium keeps 3
        val allTied = List(25) { 2 }
        assertEquals(3, StatsBoard.leaderCount(allTied, limit = 20))
        assertEquals(0, StatsBoard.leaderCount(allTied, limit = 0))
        assertEquals(0, StatsBoard.leaderCount(allTied, limit = -5))
    }

    @Test
    fun initialsStripSmallWordsWithFallbackWhenAllIgnored() {
        assertEquals("MSG", StatsEntity.computeInitials("Madison Square Garden"))
        assertEquals("N", StatsEntity.computeInitials("The National"))
        assertEquals("TT", StatsEntity.computeInitials("The The"))
        assertEquals("BAM", StatsEntity.computeInitials("Brooklyn Academy of Music"))
    }

    @Test
    fun statsBoardBuildsFromFixtureQueryWithCorrectPodiumAndTiers() =
        runTest {
            val client = UITestFixtures.client(UITestFixtures.SCENARIO_NORMAL)
            val data = client.data(ShowStatsQuery(leaders = 20))

            val totals = StatsTotals.from(data.showTotals)
            assertEquals(30, totals.shows)
            assertEquals(24, totals.artists)
            assertEquals(4, totals.venues)
            assertEquals(2019, totals.firstYear)

            val artistBoard =
                StatsBoard.build(
                    subject = StatsSubject.ARTISTS,
                    leaderStats = data.artistLeaders.map { it.statsLeader_stat },
                    everyoneStats = data.artists.map { it.statsLineup_stat },
                )
            assertEquals(19, artistBoard.leaders.size)
            assertEquals(12, artistBoard.maxCount)
            assertTrue(artistBoard.leaders[0].isPodium)
            assertTrue(artistBoard.leaders[2].isPodium)
            // 4th artist ties rank 3 (count=9) but position=3 is NOT podium
            assertEquals(3, artistBoard.leaders[3].rank)
            assertFalse(artistBoard.leaders[3].isPodium)
            assertEquals("2019\u20132025", artistBoard.leaders[0].yearsText)
            assertNull(artistBoard.leaders[0].place)

            assertEquals(2, artistBoard.tiers.size)
            assertEquals(2, artistBoard.tiers[0].count)
            assertEquals(3, artistBoard.tiers[0].entries.size)
            assertEquals(1, artistBoard.tiers[1].count)
            assertEquals(2, artistBoard.tiers[1].entries.size)

            val venueBoard =
                StatsBoard.build(
                    subject = StatsSubject.VENUES,
                    leaderStats = data.venueLeaders.map { it.statsLeader_stat },
                    everyoneStats = data.venues.map { it.statsLineup_stat },
                )
            assertEquals(4, venueBoard.leaders.size)
            assertTrue(venueBoard.tiers.isEmpty())
            assertEquals("Brooklyn, NY", venueBoard.leaders[0].place)
            assertEquals("Brooklyn, NY \u00B7 2019\u20132025", venueBoard.leaders[0].detailText)
        }
}
