package com.highforthis

import android.content.Intent
import com.highforthis.core.fixtures.UITestFixtures

internal const val EXTRA_UI_TEST_SCENARIO = "UI_TEST_SCENARIO"
internal const val EXTRA_UI_TEST_DARK = "UI_TEST_DARK"

internal fun MainActivity.configureLaunchOptions(
    intent: Intent?,
    isInitialLaunch: Boolean,
): Boolean? {
    val scenario = intent?.getStringExtra(EXTRA_UI_TEST_SCENARIO)
    val darkExtra =
        if (intent?.hasExtra(EXTRA_UI_TEST_DARK) == true) {
            intent.getBooleanExtra(EXTRA_UI_TEST_DARK, false)
        } else {
            null
        }
    if (scenario != null && (isInitialLaunch || !UITestFixtures.isEnabled)) {
        UITestFixtures.configure(
            enabled = true,
            scenario = scenario,
            forceDark = darkExtra,
            cacheDir = cacheDir,
        )
    }
    return darkExtra ?: UITestFixtures.forceDark
}
