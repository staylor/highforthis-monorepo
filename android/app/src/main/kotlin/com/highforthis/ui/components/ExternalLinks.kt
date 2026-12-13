package com.highforthis.ui.components

import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.net.toUri
import com.highforthis.core.R
import com.highforthis.core.config.WebUrls
import com.highforthis.core.model.Directions

object ExternalLinks {
    fun openWebUrl(
        context: Context,
        rawUrl: String?,
    ) {
        launchWebUrl(context, rawUrl)
    }

    fun openVenueInMaps(
        context: Context,
        venueName: String,
        address: String?,
        latitude: Double?,
        longitude: Double?,
    ) {
        val geo = Directions.geoUri(venueName, address, latitude, longitude)
        if (geo != null) {
            try {
                context.startActivity(
                    Intent(Intent.ACTION_VIEW, geo.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
                return
            } catch (_: Exception) {
                // Fall back to web Maps URL below.
            }
        }
        val web = Directions.webMapsUrl(venueName, address, latitude, longitude)
        if (web == null || !launchWebUrl(context, web)) {
            Toast.makeText(context, R.string.directions_unavailable, Toast.LENGTH_SHORT).show()
        }
    }

    private fun launchWebUrl(
        context: Context,
        rawUrl: String?,
    ): Boolean {
        val valid = WebUrls.parseWebUrl(rawUrl) ?: return false
        val uri = valid.toUri()
        return try {
            CustomTabsIntent.Builder().build().launchUrl(context, uri)
            true
        } catch (_: Throwable) {
            try {
                context.startActivity(
                    Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}
