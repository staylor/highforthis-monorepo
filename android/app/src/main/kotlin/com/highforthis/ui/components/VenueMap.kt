package com.highforthis.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import coil3.request.ImageRequest
import coil3.request.crossfade
import com.highforthis.core.R
import kotlin.math.PI
import kotlin.math.asinh
import kotlin.math.floor
import kotlin.math.tan

/**
 * Static zero-API-key venue map preview backed by OpenStreetMap slippy tiles with an offline
 * geometric grid fallback. Tapping opens the venue in the device's Maps app.
 */
@Composable
fun VenueMap(
    venueName: String,
    address: String?,
    latitude: Double,
    longitude: Double,
    modifier: Modifier = Modifier,
    interactive: Boolean = true,
) {
    val context = LocalContext.current
    val openLabel = stringResource(R.string.open_in_maps)
    val tileGrid = remember(latitude, longitude) { computeTileGrid(latitude, longitude, zoom = 15) }
    val gridLineColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)

    Box(
        modifier =
            modifier
                .fillMaxWidth()
                .height(240.dp)
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceContainer)
                .then(
                    if (interactive) {
                        Modifier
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
                            }
                    } else {
                        Modifier.testTag("venue-map")
                    },
                ),
    ) {
        // Fallback cartographic grid so offline or test runs still render cleanly.
        Canvas(modifier = Modifier.fillMaxSize()) {
            val step = 32.dp.toPx()
            var x = 0f
            while (x < size.width) {
                drawLine(gridLineColor, Offset(x, 0f), Offset(x, size.height), strokeWidth = 1f)
                x += step
            }
            var y = 0f
            while (y < size.height) {
                drawLine(gridLineColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1f)
                y += step
            }
        }

        val tileSizeDp = 280f
        Column(
            modifier =
                Modifier
                    .align(Alignment.Center)
                    .requiredSize((tileSizeDp * 3f).dp)
                    .offset(
                        x = ((0.5f - tileGrid.fracX) * tileSizeDp).dp,
                        y = ((0.5f - tileGrid.fracY) * tileSizeDp).dp,
                    ),
        ) {
            for (row in tileGrid.urls) {
                Row {
                    for (url in row) {
                        val request =
                            remember(context, url) {
                                ImageRequest
                                    .Builder(context)
                                    .data(url)
                                    .crossfade(true)
                                    .build()
                            }
                        AsyncImage(
                            model = request,
                            contentDescription = null,
                            contentScale = ContentScale.FillBounds,
                            modifier = Modifier.size(tileSizeDp.dp),
                        )
                    }
                }
            }
        }

        Surface(
            modifier =
                Modifier
                    .align(Alignment.Center)
                    .size(44.dp),
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primary,
            shadowElevation = 6.dp,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    imageVector = Icons.Default.LocationOn,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.size(26.dp),
                )
            }
        }

        if (interactive) {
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

        Surface(
            onClick = { ExternalLinks.openWebUrl(context, "https://www.openstreetmap.org/copyright") },
            modifier = Modifier.align(Alignment.BottomEnd),
            color = MaterialTheme.colorScheme.surface,
        ) {
            Text(
                text = stringResource(R.string.osm_attribution),
                style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }
    }
}

private data class OsmTileGrid(
    val urls: List<List<String>>,
    val fracX: Float,
    val fracY: Float,
)

private fun computeTileGrid(
    latitude: Double,
    longitude: Double,
    zoom: Int,
): OsmTileGrid {
    val n = 1 shl zoom
    val latRad = Math.toRadians(latitude.coerceIn(-85.0511, 85.0511))
    val exactX = (longitude + 180.0) / 360.0 * n
    val exactY = (1.0 - asinh(tan(latRad)) / PI) / 2.0 * n
    val centerX = floor(exactX).toInt()
    val centerY = floor(exactY).toInt()
    val fracX = (exactX - centerX).toFloat()
    val fracY = (exactY - centerY).toFloat()

    val urls =
        (-1..1).map { dy ->
            (-1..1).map { dx ->
                val x = ((centerX + dx) % n + n) % n
                val y = (centerY + dy).coerceIn(0, n - 1)
                "https://tile.openstreetmap.org/$zoom/$x/$y.png"
            }
        }
    return OsmTileGrid(urls = urls, fracX = fracX, fracY = fracY)
}
