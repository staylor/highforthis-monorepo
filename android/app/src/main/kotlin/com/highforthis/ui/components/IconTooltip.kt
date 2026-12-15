package com.highforthis.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.PlainTooltip
import androidx.compose.material3.Text
import androidx.compose.material3.TooltipAnchorPosition
import androidx.compose.material3.TooltipBox
import androidx.compose.material3.TooltipDefaults
import androidx.compose.material3.rememberTooltipState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import com.highforthis.core.R

/**
 * Says what a button that is only an icon does, under a resting pointer, a long press or the keyboard's
 * focus. [text] is what the button already tells a screen reader. A button in a top bar has it [below].
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IconTooltip(
    text: String,
    modifier: Modifier = Modifier,
    below: Boolean = false,
    button: @Composable () -> Unit,
) {
    TooltipBox(
        positionProvider =
            TooltipDefaults.rememberTooltipPositionProvider(
                if (below) TooltipAnchorPosition.Below else TooltipAnchorPosition.Above,
            ),
        tooltip = { PlainTooltip { Text(text) } },
        state = rememberTooltipState(),
        modifier = modifier,
        content = button,
    )
}

/** The button at the start of a screen's top bar. */
@Composable
fun BackButton(
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val label = stringResource(R.string.navigate_back)
    IconTooltip(text = label, modifier = modifier, below = true) {
        IconButton(onClick = onBack, modifier = Modifier.testTag("back-button")) {
            Icon(imageVector = Icons.AutoMirrored.Filled.ArrowBack, contentDescription = label)
        }
    }
}
