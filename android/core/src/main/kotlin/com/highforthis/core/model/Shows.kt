package com.highforthis.core.model

import com.highforthis.api.NextShowQuery
import com.highforthis.api.ShowQuery
import com.highforthis.api.fragment.Artwork_artwork
import com.highforthis.api.fragment.DatedShowsSection_shows
import com.highforthis.api.fragment.ShowList_show
import com.highforthis.core.api.ShowFilter
import java.text.Collator
import java.util.Locale

object Place {
    fun format(
        city: String?,
        state: String?,
    ): String? {
        val parts =
            listOfNotNull(
                city?.trim()?.takeIf { it.isNotEmpty() },
                state?.trim()?.takeIf { it.isNotEmpty() },
            )
        return parts.takeIf { it.isNotEmpty() }?.joinToString(", ")
    }
}

data class RowWords(
    val title: String,
    val detail: String?,
    val hasPicture: Boolean,
)

val ShowList_show.headline: String
    get() = title?.takeIf { it.isNotEmpty() } ?: artists.joinToString(" / ") { it.name }

val ShowQuery.Show.headline: String
    get() = title?.takeIf { it.isNotEmpty() } ?: artists.joinToString(" / ") { it.name }

val NextShowQuery.Node.headline: String
    get() = title?.takeIf { it.isNotEmpty() } ?: artists.joinToString(" / ") { it.name }

/**
 * List rows and CarPlay show only the headliner's artwork; if the headliner has none,
 * do not fall back to an opening act's photo.
 */
val ShowList_show.headlinerArtwork: Artwork_artwork?
    get() =
        artists
            .firstOrNull()
            ?.appleMusic
            ?.artwork
            ?.artwork_artwork

fun ShowList_show.headlinerArtworkTemplate(): ArtworkTemplate? = ArtworkTemplate.from(headlinerArtwork)

/**
 * Show detail hero picks the first artist in the billing that has artwork.
 */
val ShowQuery.Show.heroArtwork: Artwork_artwork?
    get() = artists.firstNotNullOfOrNull { it.appleMusic?.artwork?.artwork_artwork }

fun ShowQuery.Show.heroArtworkTemplate(): ArtworkTemplate? = ArtworkTemplate.from(heroArtwork)

val ShowList_show.venueDay: VenueDay?
    get() = VenueDay.parse(schedule.localDate)

fun ShowList_show.rowWords(filter: ShowFilter): RowWords =
    when {
        filter.artist != null -> {
            RowWords(
                title = venue.name,
                detail = Place.format(venue.city, venue.state),
                hasPicture = false,
            )
        }

        filter.venue != null -> {
            RowWords(
                title = headline,
                detail = null,
                hasPicture = true,
            )
        }

        else -> {
            RowWords(
                title = headline,
                detail = venue.name,
                hasPicture = true,
            )
        }
    }

data class ShowDay(
    val day: VenueDay,
    val shows: List<ShowList_show>,
) {
    val id: String
        get() = day.iso

    companion object {
        fun group(
            shows: List<ShowList_show>,
            locale: Locale = Locale.getDefault(),
        ): List<ShowDay> {
            val collator =
                Collator.getInstance(locale).apply {
                    strength = Collator.PRIMARY
                }
            val byDay = LinkedHashMap<VenueDay, MutableList<ShowList_show>>()
            for (show in shows) {
                val day = show.venueDay ?: continue
                byDay.getOrPut(day) { mutableListOf() }.add(show)
            }
            return byDay.map { (day, dayShows) ->
                ShowDay(
                    day = day,
                    shows =
                        dayShows.sortedWith { a, b ->
                            val cmp = collator.compare(a.headline, b.headline)
                            if (cmp != 0) cmp else a.headline.compareTo(b.headline)
                        },
                )
            }
        }
    }
}

data class ShowMonth(
    val monthStart: VenueDay,
    val shows: List<ShowList_show>,
) {
    val id: String
        get() = monthStart.iso

    fun heading(locale: Locale = Locale.getDefault()): String = monthStart.monthHeading(locale)

    companion object {
        fun group(
            shows: List<ShowList_show>,
            locale: Locale = Locale.getDefault(),
        ): List<ShowMonth> {
            val days = ShowDay.group(shows, locale)
            val byMonth = LinkedHashMap<VenueDay, MutableList<ShowList_show>>()
            for (day in days) {
                byMonth.getOrPut(day.day.monthStart) { mutableListOf() }.addAll(day.shows)
            }
            return byMonth.map { (monthStart, monthShows) ->
                ShowMonth(monthStart = monthStart, shows = monthShows)
            }
        }
    }
}

data class DatedShows(
    val months: List<ShowMonth>,
    val hasNextPage: Boolean,
    val loadedCount: Int = months.sumOf { it.shows.size },
) {
    val isEmpty: Boolean
        get() = months.isEmpty()

    companion object {
        val Empty = DatedShows(months = emptyList(), hasNextPage = false, loadedCount = 0)

        fun from(
            section: DatedShowsSection_shows?,
            locale: Locale = Locale.getDefault(),
        ): DatedShows {
            if (section == null || section.edges.isEmpty()) return Empty
            val shows = section.edges.map { it.node.showList_show }
            return DatedShows(
                months = ShowMonth.group(shows, locale),
                hasNextPage = section.pageInfo.hasNextPage == true,
                loadedCount = shows.size,
            )
        }
    }
}
