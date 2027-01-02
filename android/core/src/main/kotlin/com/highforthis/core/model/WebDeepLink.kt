package com.highforthis.core.model

import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

sealed interface WebDeepLinkDestination {
    data object Shows : WebDeepLinkDestination

    data class ShowDetail(
        val id: String,
    ) : WebDeepLinkDestination

    /** The shows we've been to, in the most recent year when the link doesn't say which. */
    data class History(
        val year: Int? = null,
    ) : WebDeepLinkDestination

    data class Stats(
        val subject: StatsSubject,
    ) : WebDeepLinkDestination

    data class ArtistDetail(
        val slug: String,
    ) : WebDeepLinkDestination

    data class VenueDetail(
        val slug: String,
    ) : WebDeepLinkDestination

    data object Posts : WebDeepLinkDestination

    data class PostDetail(
        val slug: String,
    ) : WebDeepLinkDestination

    data object Podcast : WebDeepLinkDestination

    data class PodcastDetail(
        val id: String,
    ) : WebDeepLinkDestination

    data class Videos(
        val year: Int? = null,
    ) : WebDeepLinkDestination

    /**
     * The restaurants and bars, to browse, or a list of them: all of them, or those that [filters] leaves. Or the one whose
     * slug is [place], as the site's search links to it.
     */
    data class Places(
        val kind: PlaceKind = PlaceKind.ALL,
        val filters: PlaceFilters = PlaceFilters(),
        val listed: Boolean = false,
        val place: String? = null,
    ) : WebDeepLinkDestination
}

object WebDeepLink {
    private val supportedSchemes = setOf("https", "http")
    private val supportedHosts = setOf("highforthis.com", "www.highforthis.com")

    fun parse(uriString: String?): WebDeepLinkDestination? {
        val raw = uriString?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val uri =
            try {
                URI(raw)
            } catch (_: Throwable) {
                return null
            }
        val scheme = uri.scheme?.lowercase() ?: return null
        val host = uri.host?.lowercase() ?: return null
        if (scheme !in supportedSchemes || host !in supportedHosts) return null

        val decodedSegments =
            try {
                uri.rawPath
                    .orEmpty()
                    .split("/")
                    .filter { it.isNotEmpty() }
                    .map(::decodePathSegment)
            } catch (_: IllegalArgumentException) {
                return null
            }
        if (decodedSegments.any { it.isEmpty() || it.contains('/') }) return null

        val segments =
            if (decodedSegments.isNotEmpty() &&
                decodedSegments[0] != "en" &&
                formatLocales.containsKey(decodedSegments[0])
            ) {
                decodedSegments.drop(1)
            } else {
                decodedSegments
            }

        return when (segments.size) {
            0 -> {
                WebDeepLinkDestination.Shows
            }

            1 -> {
                when (segments[0]) {
                    "shows" -> WebDeepLinkDestination.Shows
                    "posts" -> WebDeepLinkDestination.Posts
                    "podcast" -> WebDeepLinkDestination.Podcast
                    "videos" -> WebDeepLinkDestination.Videos()
                    "places" -> places(PlaceKind.ALL, uri)
                    else -> null
                }
            }

            2 -> {
                val second = segments[1]
                when (segments[0]) {
                    "shows" -> {
                        when (second) {
                            "list" -> WebDeepLinkDestination.Shows
                            "history" -> WebDeepLinkDestination.History()
                            "stats" -> WebDeepLinkDestination.Stats(StatsSubject.ARTISTS)
                            else -> WebDeepLinkDestination.ShowDetail(id = second)
                        }
                    }

                    "artist" -> {
                        WebDeepLinkDestination.ArtistDetail(slug = second)
                    }

                    "venue" -> {
                        WebDeepLinkDestination.VenueDetail(slug = second)
                    }

                    "post" -> {
                        WebDeepLinkDestination.PostDetail(slug = second)
                    }

                    "podcast" -> {
                        WebDeepLinkDestination.PodcastDetail(id = second)
                    }

                    "videos" -> {
                        year(second)?.let { WebDeepLinkDestination.Videos(it) }
                    }

                    "places" -> {
                        PlaceKind.entries.firstOrNull { it.path == second }?.let { places(it, uri) }
                    }

                    else -> {
                        null
                    }
                }
            }

            3 -> {
                val (section, page, third) = segments
                when {
                    section == "shows" && page == "history" -> {
                        year(third)?.let { WebDeepLinkDestination.History(it) }
                    }

                    section == "shows" && page == "stats" && third == "artist" -> {
                        WebDeepLinkDestination.Stats(StatsSubject.ARTISTS)
                    }

                    section == "shows" && page == "stats" && third == "venue" -> {
                        WebDeepLinkDestination.Stats(StatsSubject.VENUES)
                    }

                    else -> {
                        null
                    }
                }
            }

            else -> {
                null
            }
        }
    }

    private fun places(
        kind: PlaceKind,
        uri: URI,
    ): WebDeepLinkDestination.Places {
        parameter(uri, "place")?.let { return WebDeepLinkDestination.Places(kind = kind, place = it) }
        val filters = PlaceFilters(cuisine = parameter(uri, "cuisine"), neighborhood = parameter(uri, "neighborhood"))
        return WebDeepLinkDestination.Places(
            kind = kind,
            filters = filters,
            listed = !filters.isEmpty || parameter(uri, "view") == "all",
        )
    }

    /** The first of a query's values by this name, or null where it's missing or empty. */
    private fun parameter(
        uri: URI,
        name: String,
    ): String? =
        uri.rawQuery
            .orEmpty()
            .split("&")
            .firstOrNull { it.substringBefore("=") == name }
            ?.substringAfter("=", missingDelimiterValue = "")
            ?.let { raw ->
                try {
                    URLDecoder.decode(raw, StandardCharsets.UTF_8.toString())
                } catch (_: IllegalArgumentException) {
                    null
                }
            }?.takeIf { it.isNotEmpty() }

    private fun year(value: String): Int? = value.takeIf { it.length == 4 && it.all { digit -> digit in '0'..'9' } }?.toInt()

    private fun decodePathSegment(value: String): String = URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8.toString())
}
