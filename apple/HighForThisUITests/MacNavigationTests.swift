#if os(macOS)
import XCTest

/// The Mac sidebar shares a navigation column across tabs. Redrawing other tabs must keep the current detail open.
final class MacNavigationTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    @MainActor
    func testPlayingALinkedEpisodeKeepsItsPageOpen() {
        let app = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/podcast/podcast-0"])
        let play = element("episode-play-pause", in: app)
        XCTAssertTrue(play.waitForExistence(timeout: 10))
        play.click()
        XCTAssertTrue(element("open-player", in: app).waitForExistence(timeout: 10))
        // The persistent player also appears on the list. Only the episode page has the slider.
        XCTAssertTrue(app.sliders.firstMatch.waitForExistence(timeout: 10))
        XCTAssertTrue(play.isHittable)
    }

    @MainActor
    func testClosingAPlaceReturnsToItsCuisine() {
        let app = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/places"])
        let cuisine = element("cuisine-pizza", in: app)
        XCTAssertTrue(cuisine.waitForExistence(timeout: 10))
        cuisine.click()
        let pizza = element("place-corner-pizza", in: app)
        XCTAssertTrue(pizza.waitForExistence(timeout: 10))
        pizza.click()
        let sheet = element("place-open-in-maps", in: app)
        XCTAssertTrue(sheet.waitForExistence(timeout: 10))
        app.buttons["Done"].click()
        XCTAssertTrue(sheet.waitForNonExistence(timeout: 10))
        XCTAssertTrue(element("clear-filters", in: app).exists)
        XCTAssertTrue(pizza.exists)
    }

    @MainActor
    func testLinkBackToShowsOpensTheRequestedShow() {
        let app = launchApp(environment: [
            "UI_TEST_OPEN_URL": "https://highforthis.com/podcast",
            "UI_TEST_NEXT_URL": "https://highforthis.com/shows/show-2025-0",
        ])
        XCTAssertTrue(element("podcast-podcast-0", in: app).waitForExistence(timeout: 10))
        element("open-test-link", in: app).click()
        XCTAssertTrue(element("event-website", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(element("artist-sample-artist", in: app).exists)
    }
}
#endif
