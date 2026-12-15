package com.highforthis.ui.components

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.highforthis.HighForThisApplication
import com.highforthis.core.R
import com.highforthis.core.settings.AppLanguage
import com.highforthis.ui.theme.Appearance

/**
 * The menu in the top bar of each tab's first screen: the app's appearance and its language, as
 * the site's header has its dark mode switch and its list of languages.
 */
@Composable
fun SettingsMenu(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val activity = LocalActivity.current
    val appearances = (context.applicationContext as HighForThisApplication).appearance
    val appearance by appearances.chosen.collectAsStateWithLifecycle()
    val languages = remember(context) { AppLanguage.supported(context) }
    // A new language starts the activity again, so this is read once for each
    val language = remember(context) { AppLanguage.chosen(context) }
    var expanded by remember { mutableStateOf(false) }

    Box(modifier = modifier) {
        val label = stringResource(R.string.settings)
        IconTooltip(text = label, below = true) {
            IconButton(
                onClick = { expanded = true },
                modifier = Modifier.testTag("settings"),
            ) {
                Icon(imageVector = Icons.Default.Settings, contentDescription = label)
            }
        }
        DropdownMenu(
            expanded = expanded,
            onDismissRequest = { expanded = false },
        ) {
            SettingsHeading(text = stringResource(R.string.appearance))
            for (each in Appearance.entries) {
                SettingsChoice(
                    text =
                        stringResource(
                            when (each) {
                                Appearance.SYSTEM -> R.string.follow_system
                                Appearance.LIGHT -> R.string.light
                                Appearance.DARK -> R.string.dark
                            },
                        ),
                    selected = each == appearance,
                    onClick = {
                        expanded = false
                        appearances.choose(each)
                    },
                    modifier = Modifier.testTag("appearance-${each.name.lowercase()}"),
                )
            }
            HorizontalDivider()
            SettingsHeading(text = stringResource(R.string.language))
            SettingsChoice(
                text = stringResource(R.string.follow_system),
                selected = language == null,
                onClick = {
                    expanded = false
                    activity?.let { AppLanguage.choose(it, null) }
                },
                modifier = Modifier.testTag("language-system"),
            )
            for (each in languages) {
                SettingsChoice(
                    text = AppLanguage.name(each),
                    selected = each.language == language?.language,
                    onClick = {
                        expanded = false
                        activity?.let { AppLanguage.choose(it, each) }
                    },
                    modifier = Modifier.testTag("language-${each.toLanguageTag()}"),
                )
            }
        }
    }
}

@Composable
private fun SettingsHeading(
    text: String,
    modifier: Modifier = Modifier,
) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier =
            modifier
                .padding(horizontal = 12.dp, vertical = 8.dp)
                .semantics { heading() },
    )
}

/** One of a heading's choices, with a check beside the one that's chosen. */
@Composable
private fun SettingsChoice(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    DropdownMenuItem(
        text = { Text(text = text) },
        onClick = onClick,
        leadingIcon = {
            if (selected) {
                Icon(imageVector = Icons.Default.Check, contentDescription = null)
            } else {
                Spacer(modifier = Modifier.size(24.dp))
            }
        },
        modifier = modifier.semantics { this.selected = selected },
    )
}
