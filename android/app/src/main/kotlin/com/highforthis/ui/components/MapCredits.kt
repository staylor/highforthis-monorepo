package com.highforthis.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.highforthis.core.R

private val credits =
    listOf(
        R.string.open_map_tiles to "https://openmaptiles.org/",
        R.string.osm_attribution to "https://www.openstreetmap.org/copyright",
    )

/** Whose streets are on a map, in its corner. */
@Composable
fun MapCredits(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    FlowRow(
        modifier = modifier.background(MaterialTheme.colorScheme.surface),
        horizontalArrangement = Arrangement.End,
    ) {
        for ((credit, url) in credits) {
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
