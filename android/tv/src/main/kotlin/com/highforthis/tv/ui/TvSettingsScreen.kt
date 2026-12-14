package com.highforthis.tv.ui

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.tv.material3.Icon
import androidx.tv.material3.Text
import com.highforthis.core.R
import com.highforthis.core.settings.AppLanguage

/**
 * The Settings tab: the app's language. The phone has its appearance here too, but the TV app is
 * dark alone.
 */
@Composable
fun TvSettingsScreen(modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val activity = LocalActivity.current
    val languages = remember(context) { AppLanguage.supported(context) }
    // A new language starts the activity again, so this is read once for each
    val language = remember(context) { AppLanguage.chosen(context) }

    LazyColumn(
        modifier = modifier.fillMaxSize().focusRestorer(),
        contentPadding = PaddingValues(horizontal = 48.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "language") {
            TvSectionHeading(title = stringResource(R.string.language))
        }
        item(key = "language-system") {
            TvSettingsChoice(
                text = stringResource(R.string.follow_system),
                selected = language == null,
                onClick = { activity?.let { AppLanguage.choose(it, null) } },
                modifier = Modifier.testTag("language-system"),
            )
        }
        items(items = languages, key = { "language-${it.toLanguageTag()}" }) { each ->
            TvSettingsChoice(
                text = AppLanguage.name(each),
                selected = each.language == language?.language,
                onClick = { activity?.let { AppLanguage.choose(it, each) } },
                modifier = Modifier.testTag("language-${each.toLanguageTag()}"),
            )
        }
    }
}

/** One of a heading's choices, with a check beside the one that's chosen. */
@Composable
private fun TvSettingsChoice(
    text: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    TvPlatter(
        onClick = onClick,
        modifier = modifier.semantics { this.selected = selected },
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (selected) {
                Icon(imageVector = Icons.Default.Check, contentDescription = null, tint = TvColors.Accent)
            } else {
                Spacer(modifier = Modifier.size(24.dp))
            }
            Text(text = text, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}
