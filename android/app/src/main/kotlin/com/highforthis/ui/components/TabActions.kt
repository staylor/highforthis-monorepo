package com.highforthis.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.highforthis.core.R

/**
 * The end of the top bar of each tab's first screen: the settings, and before them a button that opens the search.
 * [onSearch] is null where the search has a tab of its own.
 */
@Composable
fun TabActions(onSearch: (() -> Unit)?) {
    if (onSearch != null) {
        val label = stringResource(R.string.search)
        IconTooltip(text = label, below = true) {
            IconButton(onClick = onSearch, modifier = Modifier.testTag("open-search")) {
                Icon(imageVector = Icons.Default.Search, contentDescription = label)
            }
        }
    }
    SettingsMenu()
}
