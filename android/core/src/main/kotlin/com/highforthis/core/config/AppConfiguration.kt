package com.highforthis.core.config

import com.highforthis.core.BuildConfig
import com.highforthis.core.fixtures.UITestFixtures
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

object WebUrls {
    /**
     * Validates an external HTTP/HTTPS URL, rejecting credentials, non-web schemes, and empty hosts.
     */
    fun parseWebUrl(raw: String?): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        val parsed = trimmed.toHttpUrlOrNull() ?: return null
        if (parsed.scheme != "http" && parsed.scheme != "https") return null
        if (parsed.host.isEmpty()) return null
        if (parsed.encodedUsername.isNotEmpty() || parsed.encodedPassword.isNotEmpty()) return null
        return parsed.toString()
    }
}

object AppConfiguration {
    val graphQLEndpoint: String
        get() =
            requireNotNull(WebUrls.parseWebUrl(BuildConfig.GRAPHQL_ENDPOINT)) {
                "BuildConfig.GRAPHQL_ENDPOINT is not a valid web URL: ${BuildConfig.GRAPHQL_ENDPOINT}"
            }

    val uploadsUrl: String
        get() =
            requireNotNull(WebUrls.parseWebUrl(BuildConfig.UPLOADS_URL)) {
                "BuildConfig.UPLOADS_URL is not a valid web URL: ${BuildConfig.UPLOADS_URL}"
            }

    /**
     * Builds the CMS upload URL under [uploadsRoot], returning null when [destination] or
     * [fileName] could traverse outside the uploads root.
     */
    fun uploadUrl(
        destination: String,
        fileName: String,
        uploadsRoot: String = uploadsUrl,
    ): String? {
        if (UITestFixtures.isEnabled && destination == "ui-test") {
            return UITestFixtures.mediaUri(fileName)
        }
        val folders = destination.split("/")
        if (!isSafeSegment(fileName) || fileName.contains("/") || !folders.all(::isSafeSegment)) {
            return null
        }
        val root = uploadsRoot.toHttpUrlOrNull() ?: return null
        val builder = root.newBuilder()
        for (folder in folders) {
            builder.addPathSegment(folder)
        }
        builder.addPathSegment(fileName)
        return builder.build().toString()
    }

    private fun isSafeSegment(segment: String): Boolean =
        segment.isNotEmpty() && segment != "." && segment != ".." && !segment.contains("\\")
}
