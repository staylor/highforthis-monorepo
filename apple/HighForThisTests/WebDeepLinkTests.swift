import Foundation
import Testing

@testable import HighForThis

#if os(macOS)
import AppKit
#endif

struct WebDeepLinkTests {
    @Test(
        arguments: [
            ("https://highforthis.com", WebDeepLink.shows),
            ("https://highforthis.com/", .shows),
            ("https://www.highforthis.com/shows", .shows),
            ("https://highforthis.com/shows/list", .shows),
            ("https://highforthis.com/es", .shows),
            ("https://highforthis.com/fr/shows/", .shows),
            ("https://highforthis.com/shows/history", .history()),
            ("https://highforthis.com/shows/history/2025", .history(year: 2025)),
            ("https://highforthis.com/es/shows/history/2024", .history(year: 2024)),
            ("https://highforthis.com/shows/stats", .stats(.artists)),
            ("https://highforthis.com/shows/stats/artist", .stats(.artists)),
            ("https://highforthis.com/fr/shows/stats/venue", .stats(.venues)),
            ("https://highforthis.com/shows/show-2025-0", .show(id: "show-2025-0")),
            ("https://highforthis.com/es/shows/show-2025-0", .show(id: "show-2025-0")),
            ("https://highforthis.com/artist/sample-artist", .artist(slug: "sample-artist")),
            ("https://highforthis.com/fr/artist/wilco", .artist(slug: "wilco")),
            ("https://highforthis.com/venue/sample-hall", .venue(slug: "sample-hall")),
            ("https://highforthis.com/posts", .posts),
            ("https://highforthis.com/post/best-of-2024", .post(slug: "best-of-2024")),
            ("https://highforthis.com/es/post/best-of-2024", .post(slug: "best-of-2024")),
            ("https://highforthis.com/podcast", .podcast),
            ("https://highforthis.com/podcast/podcast-0", .podcastEpisode(id: "podcast-0")),
            ("https://highforthis.com/videos", .videos()),
            ("https://highforthis.com/videos/2024", .videos(year: 2024)),
            ("https://highforthis.com/fr/videos/2019", .videos(year: 2019)),
            ("https://highforthis.com/pt/shows/history/2024", .history(year: 2024)),
            ("https://highforthis.com/places", .places(.all)),
            ("https://highforthis.com/pt/places/eats/", .places(.eats)),
            ("https://highforthis.com/fr/places/drinks?view=all", .places(.drinks, listed: true)),
            (
                "https://highforthis.com/es/places?cuisine=pizza&neighborhood=lower-east-side",
                .places(.all, PlaceFilters(cuisine: "pizza", neighborhood: "lower-east-side"), listed: true)
            ),
            ("https://highforthis.com/places?cuisine=&view=map&neighborhood", .places(.all)),
        ] as [(String, WebDeepLink)]
    )
    func `Maps public web paths in every language`(raw: String, expected: WebDeepLink) throws {
        let url = try #require(URL(string: raw))
        #expect(WebDeepLink(url: url) == expected)
    }

    @Test(
        arguments: [
            "https://example.com/shows",
            "highforthis://shows?id=show-1",
            "https://highforthis.com/admin",
            "https://highforthis.com/admin/post/1",
            "https://highforthis.com/login",
            "https://highforthis.com/graphql",
            "https://highforthis.com/podcast.xml",
            "https://highforthis.com/sitemap.xml",
            "https://highforthis.com/robots.txt",
            "https://highforthis.com/llms.txt",
            "https://highforthis.com/og/en/shows.png",
            "https://highforthis.com/.well-known/apple-app-site-association",
            "https://highforthis.com/shows/stats/unknown",
            "https://highforthis.com/shows/history/not-a-year",
            "https://highforthis.com/videos/not-a-year",
            // The app has a list of videos and no screen for one, so its page stays in the browser.
            "https://highforthis.com/video/dead-and-company",
            "https://highforthis.com/es/video/dead-and-company",
            "https://highforthis.com/unknown/section",
            "https://highforthis.com/places/all",
            "https://highforthis.com/places/eats/pizza",
        ]
    )
    func `Rejects admin, feed, asset and external URLs`(raw: String) throws {
        let url = try #require(URL(string: raw))
        #expect(WebDeepLink(url: url) == nil)
    }

    #if os(macOS)
    @Test(
        arguments: [
            "https://highforthis.com/venue/irving-plaza",
            "https://highforthis.com/post/best-of-2024",
        ]
    )
    func `Continues a Universal Link browsing activity in the open Mac window`(raw: String) throws {
        let url = try #require(URL(string: raw))
        let delegate = try #require(NSApp.delegate)
        let windowsBefore = NSApp.windows.count
        let activity = NSUserActivity(activityType: NSUserActivityTypeBrowsingWeb)
        activity.webpageURL = url
        let handled = delegate.application?(NSApp, continue: activity, restorationHandler: { _ in }) ?? false
        #expect(handled)
        #expect(NSApp.windows.count <= max(windowsBefore, 1))
    }
    #endif
}
