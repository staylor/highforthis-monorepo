package com.highforthis.core

import com.highforthis.api.ShowQuery
import com.highforthis.api.fragment.Artwork_artwork
import com.highforthis.api.fragment.DatedShowsSection_shows
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.core.api.ShowFilter
import com.highforthis.core.api.ShowKind
import com.highforthis.core.model.ApiDates
import com.highforthis.core.model.DateFormats
import com.highforthis.core.model.DatedShows
import com.highforthis.core.model.LocaleFormats
import com.highforthis.core.model.Place
import com.highforthis.core.model.ShowDay
import com.highforthis.core.model.ShowMonth
import com.highforthis.core.model.VenueDay
import com.highforthis.core.model.headline
import com.highforthis.core.model.headlinerArtwork
import com.highforthis.core.model.heroArtwork
import com.highforthis.core.model.rowWords
import java.util.Locale
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class ShowsAndDatesTests {
    @Before
    fun installLocaleFormats() = TestLocaleFormats.install()

    private fun show(
        id: String,
        title: String? = null,
        localDate: String = "2025-11-05",
        artists: List<ShowList_show.Artist> =
            listOf(
                ShowList_show.Artist(id = "a1", name = "Alpha", appleMusic = null),
                ShowList_show.Artist(id = "a2", name = "Beta", appleMusic = null),
            ),
        venueName: String = "Sample Hall",
        city: String? = "Brooklyn",
        state: String? = "NY",
    ): ShowList_show =
        ShowList_show(
            id = id,
            title = title,
            artists = artists,
            schedule = ShowList_show.Schedule(localDate = localDate),
            venue =
                ShowList_show.Venue(
                    id = "v1",
                    address = "123 Music St",
                    city = city,
                    name = venueName,
                    state = state,
                ),
        )

    @Test
    fun headlinePrefersTitleElseJoinsArtists() {
        assertEquals("Special Night", show("1", title = "Special Night").headline)
        assertEquals("Alpha / Beta", show("2", title = null).headline)
        assertEquals("Alpha / Beta", show("3", title = "").headline)
    }

    @Test
    fun headlinerArtworkOnlyUsesFirstArtistWhileDetailHeroFallsBack() {
        val openerArt = Artwork_artwork(height = 600, url = "https://img.test/{w}x{h}.jpg", width = 600)
        val listShow =
            show(
                id = "s1",
                artists =
                    listOf(
                        ShowList_show.Artist(id = "a1", name = "Headliner", appleMusic = null),
                        ShowList_show.Artist(
                            id = "a2",
                            name = "Opener",
                            appleMusic =
                                ShowList_show.AppleMusic(
                                    artwork = ShowList_show.Artwork("AppleMusicArtwork", openerArt),
                                ),
                        ),
                    ),
            )
        assertNull(listShow.headlinerArtwork)

        val detailShow =
            ShowQuery.Show(
                id = "s1",
                title = null,
                url = null,
                artists =
                    listOf(
                        ShowQuery.Artist(id = "a1", name = "Headliner", slug = "headliner", appleMusic = null),
                        ShowQuery.Artist(
                            id = "a2",
                            name = "Opener",
                            slug = "opener",
                            appleMusic =
                                ShowQuery.AppleMusic(
                                    artwork = ShowQuery.Artwork("AppleMusicArtwork", openerArt),
                                ),
                        ),
                    ),
                schedule = ShowQuery.Schedule(localDate = "2025-11-05", localTime = "20:00"),
                venue = ShowQuery.Venue(id = "v1", name = "Hall", slug = "hall"),
            )
        assertNotNull(detailShow.heroArtwork)
    }

    @Test
    fun rowWordsAdaptToArtistVenueAndGeneralFilters() {
        val s = show("1", title = "Evening Set", venueName = "Sample Hall", city = "Brooklyn", state = "NY")

        val general = s.rowWords(ShowFilter(kind = ShowKind.UPCOMING))
        assertEquals("Evening Set", general.title)
        assertEquals("Sample Hall", general.detail)
        assertTrue(general.hasPicture)

        val artist = s.rowWords(ShowFilter(kind = ShowKind.HISTORY, artist = "alpha"))
        assertEquals("Sample Hall", artist.title)
        assertEquals("Brooklyn, NY", artist.detail)
        assertFalse(artist.hasPicture)

        val venue = s.rowWords(ShowFilter(kind = ShowKind.HISTORY, venue = "sample-hall"))
        assertEquals("Evening Set", venue.title)
        assertNull(venue.detail)
        assertTrue(venue.hasPicture)
    }

    @Test
    fun placeFormattingTrimsAndDropsBlanks() {
        assertEquals("Brooklyn, NY", Place.format(" Brooklyn ", " NY "))
        assertEquals("NY", Place.format("   ", "NY"))
        assertEquals("London", Place.format("London", null))
        assertNull(Place.format(" ", ""))
    }

    @Test
    fun groupingPreservesApiDayOrderAndSortsWithinDayAndKeepsYearBoundaries() {
        val shows =
            listOf(
                show("1", title = "Zeta", localDate = "2025-12-31"),
                show("2", title = "Alpha", localDate = "2025-12-31"),
                show("3", title = "New Year", localDate = "2026-01-01"),
                show("4", title = "Late Dec", localDate = "2025-12-03"),
            )
        val days = ShowDay.group(shows, Locale.US)
        assertEquals(listOf("2025-12-31", "2026-01-01", "2025-12-03"), days.map { it.id })
        assertEquals(listOf("Alpha", "Zeta"), days[0].shows.map { it.headline })

        val months = ShowMonth.group(shows, Locale.US)
        assertEquals(listOf("2025-12-01", "2026-01-01"), months.map { it.id })
        assertEquals("December 2025", months[0].heading(Locale.US))
        assertEquals("January 2026", months[1].heading(Locale.US))

        assertEquals(DatedShows.Empty, DatedShows.from(null, Locale.US))
        val section =
            DatedShowsSection_shows(
                edges = shows.map { DatedShowsSection_shows.Edge(node = DatedShowsSection_shows.Node("Show", it)) },
                pageInfo = DatedShowsSection_shows.PageInfo(hasNextPage = true),
            )
        val grouped = DatedShows.from(section, Locale.US)
        assertFalse(grouped.isEmpty)
        assertTrue(grouped.hasNextPage)
        assertEquals(4, grouped.loadedCount)
        assertEquals(months, grouped.months)
    }

    @Test
    fun venueScheduleFormatsCivilTimeAcrossDstGapAndNullTime() {
        val dstGap = DateFormats.venueScheduleLabel("2026-03-08", "02:30", Locale.US)
        assertEquals("Sunday, March 8, 2026 at 2:30 AM", dstGap)

        val noTime = DateFormats.venueScheduleLabel("2026-03-08", null, Locale.US)
        assertEquals("Sunday, March 8, 2026", noTime)

        val day = VenueDay.parse("2025-12-03")!!
        assertEquals("03", day.badgeDay())
        assertEquals("Wed", day.badgeWeekday(Locale.US))
        assertEquals("Dec 3", day.shortDay(Locale.US))
    }

    @Test
    fun datesFollowTheLocalesOrderAndStartWithACapital() {
        // Regionless codes from locales_config.xml resolve to their catalog format locales
        val spanish = Locale.forLanguageTag("es")
        val french = Locale.forLanguageTag("fr")
        val portuguese = Locale.forLanguageTag("pt")
        val day = VenueDay.parse("2025-12-03")!!

        assertEquals("Miércoles, 3 de diciembre de 2025", day.fullDate(spanish))
        assertEquals("Diciembre de 2025", day.monthHeading(spanish))
        assertEquals("Mié, 3 de dic", day.dayWithoutYear(spanish))
        assertEquals("Mié", day.badgeWeekday(spanish))
        assertEquals("3 dic 2025", ApiDates.postedDate(1_764_781_200_000.0, spanish))
        assertEquals(
            "Miércoles, 3 de diciembre de 2025, 8:00 p. m.",
            DateFormats.venueScheduleLabel("2025-12-03", "20:00", spanish).replace('\u00a0', ' '),
        )
        assertEquals("1,234", LocaleFormats.integerFormat(spanish).format(1234))

        assertEquals("Décembre 2025", day.monthHeading(french))
        assertEquals("Mercredi 3 décembre 2025", day.fullDate(french))
        assertEquals(
            "Mercredi 3 décembre 2025 à 20:00",
            DateFormats.venueScheduleLabel("2025-12-03", "20:00", french),
        )

        assertEquals("Dezembro de 2025", day.monthHeading(portuguese))
        assertEquals("Quarta-feira, 3 de dezembro de 2025", day.fullDate(portuguese))
        assertEquals(
            "Quarta-feira, 3 de dezembro de 2025 às 20:00",
            DateFormats.venueScheduleLabel("2025-12-03", "20:00", portuguese),
        )
        assertEquals("1.234", LocaleFormats.integerFormat(portuguese).format(1234))
    }

    @Test
    fun apiDatesAlwaysFormatInNewYorkTimezone() {
        val previous = TimeZone.getDefault()
        try {
            TimeZone.setDefault(TimeZone.getTimeZone("Asia/Tokyo"))
            // 2025-11-05 00:00:00 UTC is 2025-11-04 19:00:00 EST in New York
            val epochMs = 1_762_300_800_000.0
            assertEquals("Nov 4, 2025", ApiDates.postedDate(epochMs, Locale.US))
            assertEquals("November 4, 2025", ApiDates.postedDay(epochMs, Locale.US))
        } finally {
            TimeZone.setDefault(previous)
        }
    }
}
