package com.highforthis.core.model

import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

sealed interface WatchShowDestination {
    data object UpcomingList : WatchShowDestination

    data class ShowDetail(
        val id: String,
        val title: String,
    ) : WatchShowDestination
}

object WatchShowLink {
    const val SCHEME = "highforthis"
    const val HOST = "shows"

    fun buildUri(
        id: String? = null,
        title: String? = null,
    ): String {
        val showId = id?.trim()?.takeIf { it.isNotEmpty() } ?: return "$SCHEME://$HOST"
        val encodedId = encode(showId)
        val showTitle = title?.trim()?.takeIf { it.isNotEmpty() }
        return if (showTitle != null) {
            "$SCHEME://$HOST?id=$encodedId&title=${encode(showTitle)}"
        } else {
            "$SCHEME://$HOST?id=$encodedId"
        }
    }

    fun parse(uriString: String?): WatchShowDestination? {
        val raw = uriString?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val uri =
            try {
                URI(raw)
            } catch (_: Throwable) {
                return null
            }
        if (!SCHEME.equals(uri.scheme, ignoreCase = true)) return null
        if (!HOST.equals(uri.host, ignoreCase = true)) return null
        val path = uri.rawPath.orEmpty()
        if (path.isNotEmpty() && path != "/") return null

        val params = parseQuery(uri.rawQuery) ?: return null
        val id = params["id"]?.takeIf { it.isNotEmpty() }
        return if (id != null) {
            WatchShowDestination.ShowDetail(
                id = id,
                title = params["title"].orEmpty(),
            )
        } else {
            WatchShowDestination.UpcomingList
        }
    }

    private fun parseQuery(rawQuery: String?): Map<String, String>? {
        if (rawQuery.isNullOrEmpty()) return emptyMap()
        val result = mutableMapOf<String, String>()
        return try {
            for (pair in rawQuery.split("&")) {
                if (pair.isEmpty()) continue
                val idx = pair.indexOf('=')
                val key = decode(if (idx >= 0) pair.substring(0, idx) else pair)
                val value = if (idx >= 0) decode(pair.substring(idx + 1)) else ""
                result.putIfAbsent(key, value)
            }
            result
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8.toString()).replace("+", "%20")

    private fun decode(value: String): String = URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8.toString())
}
