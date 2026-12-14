package com.highforthis.core.fixtures

import com.highforthis.core.api.HighForThisClient
import okhttp3.OkHttpClient

/**
 * Release no-op stub: fixture code and test audio are excluded from Release builds.
 */
object UITestFixtures {
    val isEnabled: Boolean
        get() = false

    val appKeepsLanguage: Boolean
        get() = false

    fun client(): HighForThisClient = error("UITestFixtures are not available in Release builds")

    fun imageOkHttpClient(baseClient: OkHttpClient): OkHttpClient = baseClient

    fun mediaUri(fileName: String): String = error("UITestFixtures are not available in Release builds: $fileName")
}
