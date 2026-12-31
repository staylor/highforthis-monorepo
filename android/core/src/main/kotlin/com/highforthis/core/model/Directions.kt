package com.highforthis.core.model

import java.net.URLEncoder
import java.nio.charset.StandardCharsets

object Directions {
    fun hasValidCoordinates(
        latitude: Double?,
        longitude: Double?,
    ): Boolean {
        if (latitude == null || longitude == null) return false
        if (!latitude.isFinite() || !longitude.isFinite()) return false
        return latitude in -90.0..90.0 && longitude in -180.0..180.0
    }

    /**
     * Builds an Android `geo:` URI for viewing a venue in Maps.
     */
    fun geoUri(
        venueName: String,
        address: String? = null,
        latitude: Double? = null,
        longitude: Double? = null,
    ): String? {
        val trimmedAddress = singleLineAddress(address)
        val trimmedName = venueName.trim()
        if (hasValidCoordinates(latitude, longitude)) {
            val label = trimmedName.ifEmpty { trimmedAddress.orEmpty() }
            val query =
                if (label.isNotEmpty()) {
                    encode("$latitude,$longitude($label)")
                } else {
                    "$latitude,$longitude"
                }
            return "geo:$latitude,$longitude?q=$query"
        }
        val queryText = trimmedAddress ?: trimmedName.takeIf { it.isNotEmpty() } ?: return null
        return "geo:0,0?q=${encode(queryText)}"
    }

    /**
     * Builds a driving directions URI for Android Auto (`ACTION_NAVIGATE` / Maps): to the address, or to the
     * coordinates when there's no address.
     */
    fun drivingDirectionsUri(
        address: String?,
        latitude: Double? = null,
        longitude: Double? = null,
    ): String? {
        val trimmed = singleLineAddress(address)
        return when {
            trimmed != null -> "geo:0,0?q=${encode(trimmed)}"
            hasValidCoordinates(latitude, longitude) -> "geo:$latitude,$longitude"
            else -> null
        }
    }

    /**
     * Fallback browser Maps URL when no Maps app is installed.
     */
    fun webMapsUrl(
        venueName: String,
        address: String? = null,
        latitude: Double? = null,
        longitude: Double? = null,
    ): String? {
        val query =
            singleLineAddress(address)
                ?: if (hasValidCoordinates(latitude, longitude)) {
                    "$latitude,$longitude"
                } else {
                    venueName.trim().takeIf { it.isNotEmpty() }
                        ?: return null
                }
        return "https://maps.google.com/?q=${encode(query)}"
    }

    private fun singleLineAddress(address: String?): String? =
        address
            ?.lineSequence()
            ?.map { it.trim() }
            ?.filter { it.isNotEmpty() }
            ?.joinToString(", ")
            ?.takeIf { it.isNotEmpty() }

    private fun encode(value: String): String = URLEncoder.encode(value, StandardCharsets.UTF_8.toString()).replace("+", "%20")
}
