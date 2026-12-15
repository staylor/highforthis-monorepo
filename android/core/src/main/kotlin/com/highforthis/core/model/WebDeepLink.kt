package com.highforthis.core.model

import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

sealed interface WebDeepLinkDestination {
    data object Shows : WebDeepLinkDestination

    data class ShowDetail(
        val id: String,
    ) : WebDeepLinkDestination

    data object History : WebDeepLinkDestination

    data object Stats : WebDeepLinkDestination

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

    data object Videos : WebDeepLinkDestination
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
                    "videos" -> WebDeepLinkDestination.Videos
                    else -> null
                }
            }

            2 -> {
                val second = segments[1]
                when (segments[0]) {
                    "shows" -> {
                        when (second) {
                            "list" -> WebDeepLinkDestination.Shows
                            "history" -> WebDeepLinkDestination.History
                            "stats" -> WebDeepLinkDestination.Stats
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
                        if (isYear(second)) WebDeepLinkDestination.Videos else null
                    }

                    "video" -> {
                        WebDeepLinkDestination.Videos
                    }

                    else -> {
                        null
                    }
                }
            }

            3 -> {
                when {
                    segments[0] == "shows" && segments[1] == "history" && isYear(segments[2]) -> {
                        WebDeepLinkDestination.History
                    }

                    segments[0] == "shows" &&
                        segments[1] == "stats" &&
                        (segments[2] == "artist" || segments[2] == "venue") -> {
                        WebDeepLinkDestination.Stats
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

    private fun isYear(value: String): Boolean = value.length == 4 && value.all { it in '0'..'9' }

    private fun decodePathSegment(value: String): String = URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8.toString())
}
