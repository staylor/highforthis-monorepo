package com.highforthis.core.model

import com.highforthis.api.ShowStatsQuery
import com.highforthis.api.fragment.Artwork_artwork
import com.highforthis.api.fragment.StatsLeader_stat
import com.highforthis.api.fragment.StatsLineup_stat
import java.util.Locale
import kotlin.math.max
import kotlin.math.min

enum class StatsSubject {
    ARTISTS,
    VENUES,
}

data class StatsTotals(
    val shows: Int,
    val artists: Int,
    val venues: Int,
    val firstYear: Int?,
) {
    companion object {
        fun from(totals: ShowStatsQuery.ShowTotals): StatsTotals =
            StatsTotals(
                shows = totals.shows,
                artists = totals.artists,
                venues = totals.venues,
                firstYear = parseYear(totals.firstLocalDate),
            )
    }
}

data class StatsEntity(
    val id: String,
    val name: String,
    val slug: String,
    val subject: StatsSubject,
) {
    val initials: String
        get() = computeInitials(name)

    companion object {
        private val IGNORED_WORDS = setOf("a", "and", "at", "of", "the", "&")

        fun computeInitials(name: String): String {
            val words = name.trim().split(Regex("""\s+""")).filter { it.isNotEmpty() }
            if (words.isEmpty()) return ""
            val significant = words.filter { it.lowercase(Locale.US) !in IGNORED_WORDS }
            val chosen = significant.ifEmpty { words }
            return chosen.take(3).mapNotNull { it.firstOrNull()?.uppercaseChar() }.joinToString("")
        }
    }
}

data class StatsLeader(
    val position: Int,
    val rank: Int,
    val entity: StatsEntity,
    val count: Int,
    val firstYear: Int?,
    val lastYear: Int?,
    val place: String?,
    val artwork: Artwork_artwork?,
) {
    val isPodium: Boolean
        get() = position < StatsBoard.PODIUM_COUNT

    val artworkTemplate: ArtworkTemplate?
        get() = ArtworkTemplate.from(artwork)

    val yearsText: String?
        get() {
            val start = firstYear ?: return null
            val end = lastYear ?: start
            val lo = min(start, end)
            val hi = max(start, end)
            return if (lo == hi) lo.toString() else "$lo\u2013$hi"
        }

    val detailText: String?
        get() =
            when {
                place != null && yearsText != null -> "$place \u00B7 $yearsText"
                place != null -> place
                else -> yearsText
            }
}

data class StatsLineupEntry(
    val entity: StatsEntity,
    val count: Int,
)

data class StatsTier(
    val count: Int,
    val entries: List<StatsLineupEntry>,
)

data class StatsBoard(
    val subject: StatsSubject,
    val leaders: List<StatsLeader>,
    val tiers: List<StatsTier>,
    val maxCount: Int,
) {
    companion object {
        const val DEFAULT_LEADER_LIMIT = 20
        const val PODIUM_COUNT = 3

        /**
         * Competition ranking: ties share their rank and the next distinct count skips ahead.
         */
        fun ranks(counts: List<Int>): List<Int> {
            val result = ArrayList<Int>(counts.size)
            for (i in counts.indices) {
                val rank = if (i > 0 && counts[i] == counts[i - 1]) result[i - 1] else i + 1
                result.add(rank)
            }
            return result
        }

        /**
         * Stops the leaderboard before a count tier that would run past [limit], while always
         * keeping at least [PODIUM_COUNT] leaders when enough items exist.
         */
        fun leaderCount(
            counts: List<Int>,
            limit: Int = DEFAULT_LEADER_LIMIT,
        ): Int {
            if (limit <= 0) return 0
            if (counts.size <= limit) return counts.size
            var end = limit
            val overflowCount = counts[limit]
            while (end > 0 && counts[end - 1] == overflowCount) {
                end -= 1
            }
            return max(end, min(PODIUM_COUNT, counts.size))
        }

        fun build(
            subject: StatsSubject,
            leaderStats: List<StatsLeader_stat>,
            everyoneStats: List<StatsLineup_stat>,
            limit: Int = DEFAULT_LEADER_LIMIT,
        ): StatsBoard {
            val lineup =
                everyoneStats.mapNotNull { stat ->
                    stat.toEntity(subject)?.let { StatsLineupEntry(it, stat.count) }
                }
            val leaderBySlug =
                leaderStats
                    .mapNotNull { stat ->
                        val entity = stat.statsLineup_stat.toEntity(subject) ?: return@mapNotNull null
                        entity.slug to stat
                    }.toMap()

            val counts = lineup.map { it.count }
            val computedRanks = ranks(counts)
            val cutoff = min(leaderCount(counts, limit), leaderStats.size)

            val leaders =
                lineup.take(cutoff).mapIndexed { index, entry ->
                    val detail = leaderBySlug[entry.entity.slug]
                    val firstYear = parseYear(detail?.firstLocalDate)
                    val lastYear = parseYear(detail?.lastLocalDate)
                    val place =
                        if (subject == StatsSubject.VENUES) {
                            val venue = detail?.entity?.onVenue
                            Place.format(venue?.city, venue?.state)
                        } else {
                            null
                        }
                    val artwork =
                        if (subject == StatsSubject.ARTISTS) {
                            detail
                                ?.entity
                                ?.onArtist
                                ?.appleMusic
                                ?.artwork
                                ?.artwork_artwork
                        } else {
                            null
                        }
                    StatsLeader(
                        position = index,
                        rank = computedRanks[index],
                        entity = entry.entity,
                        count = entry.count,
                        firstYear = firstYear,
                        lastYear = lastYear,
                        place = place,
                        artwork = artwork,
                    )
                }

            val tiers = mutableListOf<StatsTier>()
            for (entry in lineup.drop(cutoff)) {
                val last = tiers.lastOrNull()
                if (last != null && last.count == entry.count) {
                    tiers[tiers.lastIndex] = last.copy(entries = last.entries + entry)
                } else {
                    tiers.add(StatsTier(count = entry.count, entries = listOf(entry)))
                }
            }

            return StatsBoard(
                subject = subject,
                leaders = leaders,
                tiers = tiers,
                maxCount = counts.firstOrNull() ?: 0,
            )
        }
    }
}

private fun StatsLineup_stat.toEntity(subject: StatsSubject): StatsEntity? =
    when (subject) {
        StatsSubject.ARTISTS -> {
            entity.onArtist?.let {
                StatsEntity(id = it.id, name = it.name, slug = it.slug, subject = subject)
            }
        }

        StatsSubject.VENUES -> {
            entity.onVenue?.let {
                StatsEntity(id = it.id, name = it.name, slug = it.slug, subject = subject)
            }
        }
    }

internal fun parseYear(localDate: String?): Int? {
    if (localDate == null || localDate.length < 4) return null
    return localDate.substring(0, 4).toIntOrNull()
}
