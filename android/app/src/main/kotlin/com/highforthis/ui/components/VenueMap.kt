package com.highforthis.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.highforthis.core.R
import com.highforthis.core.config.AppConfiguration

private val mapCredits =
    listOf(
        R.string.open_map_tiles to "https://openmaptiles.org/",
        R.string.osm_attribution to "https://www.openstreetmap.org/copyright",
    )

/**
 * The website's picture of the streets around a venue, with a pin in its middle. Tapping it opens the
 * venue in the device's Maps app, and so does the plain card there is until the server has drawn it.
 */
@Composable
fun VenueMap(
    venueName: String,
    address: String?,
    latitude: Double,
    longitude: Double,
    previewPath: String?,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val openLabel = stringResource(R.string.open_in_maps)
    val theme = if (MaterialTheme.colorScheme.surface.luminance() < 0.5f) "dark" else "light"
    val previewUrl = remember(previewPath, theme) { previewPath?.let { AppConfiguration.uploadUrl(it, "$theme.webp") } }

    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .height(240.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceContainer)
                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(16.dp))
                .testTag("venue-map")
                .semantics { contentDescription = openLabel }
                .clickable(role = Role.Button, onClickLabel = openLabel) {
                    ExternalLinks.openVenueInMaps(
                        context = context,
                        venueName = venueName,
                        address = address,
                        latitude = latitude,
                        longitude = longitude,
                    )
                },
    ) {
        Icon(
            imageVector = Icons.Default.LocationOn,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.primary,
            modifier = Modifier.align(Alignment.Center).size(44.dp),
        )

        if (previewUrl != null) {
            AsyncImage(
                model = previewUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            FlowRow(
                modifier = Modifier.align(Alignment.BottomEnd).background(MaterialTheme.colorScheme.surface),
                horizontalArrangement = Arrangement.End,
            ) {
                for ((credit, url) in mapCredits) {
                    Text(
                        text = stringResource(credit),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier =
                            Modifier
                                .clickable { ExternalLinks.openWebUrl(context, url) }
                                .padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
        }

        Surface(
            modifier =
                Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp),
            shape = RoundedCornerShape(999.dp),
            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
            tonalElevation = 2.dp,
        ) {
            Text(
                text = openLabel,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            )
        }
    }
}
