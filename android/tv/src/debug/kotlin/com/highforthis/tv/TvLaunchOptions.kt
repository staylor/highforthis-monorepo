package com.highforthis.tv

import android.content.Intent
import com.highforthis.core.fixtures.UITestFixtures

internal const val EXTRA_UI_TEST_SCENARIO = "UI_TEST_SCENARIO"

internal fun TvMainActivity.configureTvLaunchOptions(
    intent: Intent?,
    isInitialLaunch: Boolean,
) {
    val scenario = intent?.getStringExtra(EXTRA_UI_TEST_SCENARIO)
    if (scenario != null && (isInitialLaunch || !UITestFixtures.isEnabled)) {
        UITestFixtures.configure(
            enabled = true,
            scenario = scenario,
            cacheDir = cacheDir,
        )
    }
}
