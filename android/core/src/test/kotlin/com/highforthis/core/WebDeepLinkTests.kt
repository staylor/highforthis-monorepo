package com.highforthis.core

import com.highforthis.core.model.PlaceFilters
import com.highforthis.core.model.PlaceKind
import com.highforthis.core.model.StatsSubject
import com.highforthis.core.model.WebDeepLink
import com.highforthis.core.model.WebDeepLinkDestination
import com.highforthis.core.model.formatLocales
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WebDeepLinkTests {
    @Test
    fun parsesPublicPagesAcrossSupportedLanguages() {
        val cases =
            listOf(
                "https://highforthis.com" to WebDeepLinkDestination.Shows,
                "https://highforthis.com/" to WebDeepLinkDestination.Shows,
                "https://www.highforthis.com/es" to WebDeepLinkDestination.Shows,
                "https://highforthis.com/fr/" to WebDeepLinkDestination.Shows,
                "https://highforthis.com/shows" to WebDeepLinkDestination.Shows,
                "https://highforthis.com/shows/list" to WebDeepLinkDestination.Shows,
                "https://highforthis.com/es/shows" to WebDeepLinkDestination.Shows,
                "https://highforthis.com/shows/show-2025-0" to WebDeepLinkDestination.ShowDetail("show-2025-0"),
                "https://highforthis.com/fr/shows/show-2025-0?utm_source=share" to
                    WebDeepLinkDestination.ShowDetail("show-2025-0"),
                "https://highforthis.com/shows/history" to WebDeepLinkDestination.History(),
                "https://highforthis.com/es/shows/history/2025" to WebDeepLinkDestination.History(2025),
                "https://highforthis.com/shows/stats" to WebDeepLinkDestination.Stats(StatsSubject.ARTISTS),
                "https://highforthis.com/shows/stats/artist" to WebDeepLinkDestination.Stats(StatsSubject.ARTISTS),
                "https://highforthis.com/fr/shows/stats/venue" to WebDeepLinkDestination.Stats(StatsSubject.VENUES),
                "https://highforthis.com/artist/sample-artist" to
                    WebDeepLinkDestination.ArtistDetail("sample-artist"),
                "https://highforthis.com/es/artist/sigur%20r%C3%B3s" to
                    WebDeepLinkDestination.ArtistDetail("sigur rós"),
                "https://highforthis.com/venue/sample-hall" to
                    WebDeepLinkDestination.VenueDetail("sample-hall"),
                "https://highforthis.com/posts" to WebDeepLinkDestination.Posts,
                "https://highforthis.com/post/post-0" to WebDeepLinkDestination.PostDetail("post-0"),
                "https://highforthis.com/fr/post/post-0#section" to WebDeepLinkDestination.PostDetail("post-0"),
                "https://highforthis.com/podcast" to WebDeepLinkDestination.Podcast,
                "https://highforthis.com/podcast/podcast-0" to
                    WebDeepLinkDestination.PodcastDetail("podcast-0"),
                "https://highforthis.com/videos" to WebDeepLinkDestination.Videos(),
                "https://highforthis.com/videos/2025" to WebDeepLinkDestination.Videos(2025),
                "https://highforthis.com/es/videos/2019" to WebDeepLinkDestination.Videos(2019),
                "https://highforthis.com/pt/shows/history/2025" to WebDeepLinkDestination.History(2025),
                "https://highforthis.com/places" to WebDeepLinkDestination.Places(),
                "https://highforthis.com/es/places/eats" to WebDeepLinkDestination.Places(PlaceKind.EATS),
                "https://highforthis.com/places/drinks?view=all" to
                    WebDeepLinkDestination.Places(PlaceKind.DRINKS, listed = true),
                "https://highforthis.com/fr/places?cuisine=pizza&neighborhood=east-village" to
                    WebDeepLinkDestination.Places(filters = PlaceFilters("pizza", "east-village"), listed = true),
                "https://highforthis.com/places?cuisine=&view=map&neighborhood" to WebDeepLinkDestination.Places(),
                "https://highforthis.com/places?place=corner-pizza" to WebDeepLinkDestination.Places(place = "corner-pizza"),
                "https://highforthis.com/fr/places?place=" to WebDeepLinkDestination.Places(),
            )

        for ((url, expected) in cases) {
            assertEquals("URL $url", expected, WebDeepLink.parse(url))
        }
    }

    @Test
    fun rejectsAdminApiFeedAndForeignUrls() {
        val rejected =
            listOf(
                null,
                "",
                "highforthis://shows?id=show-2025-0",
                "mailto:hello@highforthis.com",
                "https://example.com/shows",
                "https://api.highforthis.com/graphql",
                "https://highforthis.com/admin",
                "https://highforthis.com/admin/show",
                "https://highforthis.com/es/admin",
                "https://highforthis.com/login",
                "https://highforthis.com/graphql",
                "https://highforthis.com/podcast.xml",
                "https://highforthis.com/sitemap.xml",
                "https://highforthis.com/robots.txt",
                "https://highforthis.com/llms.txt",
                "https://highforthis.com/.well-known/assetlinks.json",
                "https://highforthis.com/og/en/posts.png",
                "https://highforthis.com/videos/not-a-year",
                // The app has a list of videos and no screen for one, so its page stays in the browser.
                "https://highforthis.com/video/live-set",
                "https://highforthis.com/es/video/live-set",
                "https://highforthis.com/shows/history/not-a-year",
                "https://highforthis.com/shows/history/2025/page",
                "https://highforthis.com/shows/stats/nope",
                "https://highforthis.com/places/nope",
                "https://highforthis.com/places/eats/pizza",
                "https://highforthis.com/places?cuisine=%ZZ",
            )

        for (url in rejected) {
            assertNull("Expected null for $url", WebDeepLink.parse(url))
        }
    }

    /**
     * The phone app's manifest lists by hand the paths that open it. Each is one the app has a screen for, and a
     * language the catalog adds needs its own lines there, the same as English has.
     */
    @Test
    fun theManifestClaimsThePagesTheAppShowsInEveryLanguage() {
        val manifest = File("../app/src/main/AndroidManifest.xml").readText()
        val claims =
            Regex("""<data android:(path|pathPrefix)="([^"]+)" />""")
                .findAll(manifest)
                .map { it.groupValues[1] to it.groupValues[2] }
                .toSet()
        val languages = formatLocales.keys - "en"
        val english = claims.filter { (_, path) -> languages.none { path == "/$it" || path.startsWith("/$it/") } }
        assertTrue("The manifest claims the home page", ("path" to "/") in english)

        for (language in languages) {
            val expected =
                english.map { (kind, path) -> kind to if (path == "/") "/$language" else "/$language$path" } +
                    ("path" to "/$language/")
            val claimed = claims.filter { (_, path) -> path == "/$language" || path.startsWith("/$language/") }
            assertEquals("The manifest's paths in $language", expected.toSet(), claimed.toSet())
        }
        for ((kind, path) in claims) {
            // A prefix is claimed for the pages under it, such as an artist's.
            val page = if (kind == "pathPrefix") path + (if (path.endsWith("/videos/")) "2025" else "sample") else path
            assertNotNull("The app has a screen for $page", WebDeepLink.parse("https://highforthis.com$page"))
        }
    }
}
