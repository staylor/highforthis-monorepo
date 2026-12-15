package com.highforthis.tv.ui

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.focusRestorer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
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
            TvChoice(
                text = stringResource(R.string.follow_system),
                selected = language == null,
                onClick = { activity?.let { AppLanguage.choose(it, null) } },
                modifier = Modifier.testTag("language-system"),
            )
        }
        items(items = languages, key = { "language-${it.toLanguageTag()}" }) { each ->
            TvChoice(
                text = AppLanguage.name(each),
                selected = each.language == language?.language,
                onClick = { activity?.let { AppLanguage.choose(it, each) } },
                modifier = Modifier.testTag("language-${each.toLanguageTag()}"),
            )
        }
    }
}
