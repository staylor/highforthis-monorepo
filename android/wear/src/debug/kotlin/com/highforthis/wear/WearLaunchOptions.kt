package com.highforthis.wear

import android.content.Context
import android.content.Intent
import com.highforthis.core.fixtures.UITestFixtures

internal object WearLaunchOptions {
    const val EXTRA_UI_TEST_SCENARIO = "UI_TEST_SCENARIO"
    const val EXTRA_UI_TEST_WIDGET_URL = "UI_TEST_WIDGET_URL"
}

internal fun Context.configureWearLaunchOptions(intent: Intent?): String? {
    val scenario = intent?.getStringExtra(WearLaunchOptions.EXTRA_UI_TEST_SCENARIO)
    val widgetUrl = intent?.getStringExtra(WearLaunchOptions.EXTRA_UI_TEST_WIDGET_URL)
    if (scenario != null || widgetUrl != null) {
        UITestFixtures.configure(
            enabled = true,
            scenario = scenario ?: UITestFixtures.SCENARIO_NORMAL,
            widgetDeepLink = widgetUrl,
            cacheDir = cacheDir,
        )
    }
    return widgetUrl?.takeIf { it.isNotBlank() }
}
