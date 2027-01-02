import XCTest

#if os(tvOS)
/// Apple TV flows, driven with the Siri Remote.
final class TVNavigationTests: XCTestCase {
    @MainActor private var remote: XCUIRemote { .shared }

    override func setUp() {
        continueAfterFailure = false
    }

    @MainActor
    func testShowArtistAndVenueNavigation() {
        let app = launch()
        select("History", in: app)
        press(.down, untilFocusIsOn: row("show-show-2025-0", in: app))
        remote.press(.select)
        let artist = row("artist-sample-artist", in: app)
        waitForFocus(on: artist)
        // tvOS has no web browser to open where the show is sold.
        XCTAssertFalse(element("event-website", in: app).exists)
        screenshot("Show", app)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["Artist Website"].exists)
        // An artist's shows say where they were, rather than the artist's name again.
        let artistsShow = element("show-show-2025-0", in: app)
        XCTAssertTrue(artistsShow.label.contains("Sample Hall"), artistsShow.label)
        screenshot("Artist", app)
        remote.press(.menu)
        waitForFocus(on: artist)
        press(.down, untilFocusIsOn: row("venue-sample-hall", in: app))
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["123 Music Street"].waitForExistence(timeout: 10))
        // A venue's shows say who played, but not where.
        let venuesShow = element("show-show-2025-0", in: app)
        XCTAssertTrue(venuesShow.waitForExistence(timeout: 10))
        XCTAssertFalse(venuesShow.label.contains("Sample Hall"), venuesShow.label)
        screenshot("Venue", app)
    }

    @MainActor
    func testPlacesAreBrowsedFilteredAndOpened() {
        let app = launch()
        select("Places", in: app)
        XCTAssertTrue(element("places-map", in: app).waitForExistence(timeout: 10))
        // The kinds come first, then every place, then the cuisines and the neighborhoods.
        press(.down, untilFocusIsOn: app.buttons["view-all-places"], times: 4)
        screenshot("Places", app)
        press(.down, untilFocusIsOn: app.buttons["cuisine-pizza"])
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["2 places"].waitForExistence(timeout: 10))
        screenshot("Pizza", app)

        // A menu has only what the other one leaves.
        let neighborhood = app.buttons["filter-neighborhood"]
        press(.down, untilFocusIsOn: neighborhood)
        remote.press(.select)
        press(.down, untilFocusIsOn: menuItem("Bushwick", in: app), times: 4)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["1 place"].waitForExistence(timeout: 10))
        XCTAssertFalse(element("place-corner-pizza", in: app).exists)
        waitForFocus(on: neighborhood)
        press(.down, untilFocusIsOn: row("clear-filters", in: app))
        remote.press(.select)

        let pizza = row("place-corner-pizza", in: app)
        XCTAssertTrue(pizza.waitForExistence(timeout: 10))
        press(.down, untilFocusIsOn: pizza, times: 8)
        screenshot("Every Place", app)
        remote.press(.select)
        let detail = element("place-detail", in: app)
        waitForFocus(on: detail)
        XCTAssertTrue(detail.label.contains("Get the square slice."), detail.label)
        // tvOS has neither a web browser nor Maps.
        XCTAssertFalse(element("place-website", in: app).exists)
        XCTAssertFalse(element("place-open-in-maps", in: app).exists)
        screenshot("Place", app)
        remote.press(.menu)
        waitForFocus(on: pizza)

        // One with nothing but a name opens too, and goes back.
        let bar = row("place-old-bar", in: app)
        press(.down, untilFocusIsOn: bar, times: 8)
        remote.press(.select)
        waitForFocus(on: detail)
        screenshot("Place With Only a Name", app)
        remote.press(.menu)
        waitForFocus(on: bar)

        // The title over the filters takes no focus, and doesn't keep it from the tabs.
        press(.up, untilFocusIsOn: app.tabBars.buttons["Places"], times: 16)
    }

    @MainActor
    func testALongPlaceDescriptionScrollsToItsAddressAndBack() {
        let app = launch(scenario: "longPlace")
        select("Places", in: app)
        press(.down, untilFocusIsOn: app.buttons["view-all-places"], times: 4)
        press(.down, untilFocusIsOn: app.buttons["cuisine-pizza"])
        remote.press(.select)
        press(.down, untilFocusIsOn: row("place-corner-pizza", in: app), times: 8)
        remote.press(.select)
        let detail = element("place-detail", in: app)
        waitForFocus(on: detail)
        let address = element("place-address", in: app)
        press(.down, untilFocusIsOn: address, times: 18, interval: 0.65)
        XCTAssertTrue(address.label.contains("1 Sample Street"))
        XCTAssertLessThanOrEqual(address.frame.maxY, app.frame.maxY)
        press(.up, untilFocusIsOn: detail, times: 18, interval: 0.65)
    }

    @MainActor
    func testTheListStaysPutWhenNothingIsOnTheMap() {
        let app = launch(scenario: "noPinnedBars")
        select("Places", in: app)
        XCTAssertTrue(element("places-map", in: app).waitForExistence(timeout: 10))
        let kinds = element("place-kind", in: app)
        let corner = kinds.frame.origin
        press(.down, untilFocusIsOn: app.buttons["All"])
        press(.right, untilFocusIsOn: app.buttons["Drinks"])
        XCTAssertTrue(element("place-old-bar", in: app).waitForExistence(timeout: 10))
        XCTAssertEqual(kinds.frame.minX, corner.x, accuracy: 1)
        XCTAssertEqual(kinds.frame.minY, corner.y, accuracy: 1)
        screenshot("Nothing on the Map", app)
        press(.left, untilFocusIsOn: app.buttons["All"])
        XCTAssertTrue(app.buttons["view-all-places"].waitForExistence(timeout: 10))
        XCTAssertEqual(kinds.frame.minX, corner.x, accuracy: 1)
        XCTAssertEqual(kinds.frame.minY, corner.y, accuracy: 1)
    }

    @MainActor
    func testStatsLinkToTheirArtistsAndVenues() {
        let app = launch()
        select("Stats", in: app)
        // The choice of artists or venues comes first, then the leaderboard.
        let venues = app.buttons["Venues"]
        let leader = app.buttons["stats-sample-artist"]
        press(.down, untilFocusIsOn: leader, times: 4)
        screenshot("Stats", app)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        remote.press(.menu)
        waitForFocus(on: leader)
        // Focus comes up to the chosen segment, Artists, and moves across to Venues.
        press(.up, untilFocusIsOn: app.buttons["Artists"], times: 4)
        press(.right, untilFocusIsOn: venues)
        remote.press(.select)
        let venue = app.buttons["stats-sample-hall"]
        press(.down, untilFocusIsOn: venue, times: 4)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["123 Music Street"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testStatsLineupReachesEveryTierWithTheRemote() {
        let app = launch(scenario: "loneArtist")
        select("Stats", in: app)
        // Down through the 19 leaderboard rows into the centered "Twice" tier (artists 20-22). The "Once" tier's only
        // name is centered under the middle one, so nothing is straight below the first or the last: Down from either
        // needs the name's focus section, which fills its line.
        let middle = app.buttons["stats-artist-21"]
        let alone = app.buttons["stats-artist-23"]
        press(.down, untilFocusIsOn: middle, times: 24, interval: 0.65)
        press(.left, untilFocusIsOn: app.buttons["stats-artist-20"])
        press(.down, untilFocusIsOn: alone)
        screenshot("Stats Lineup", app)
        press(.up, untilFocusIsOn: middle)
        press(.right, untilFocusIsOn: app.buttons["stats-artist-22"])
        press(.down, untilFocusIsOn: alone)
    }

    @MainActor
    func testSearchFindsAnArtistAndEveryShow() {
        let app = launch(scenario: "newPlace")
        select("Places", in: app)
        XCTAssertTrue(element("places-map", in: app).waitForExistence(timeout: 10))
        select("Search", in: app)
        let field = app.searchFields.firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        screenshot("Search Hint", app)
        // Typing goes to the keyboard once one of its keys has focus.
        let focusedKey = app.keys.matching(NSPredicate(format: "hasFocus == true")).firstMatch
        for _ in 0..<3 where !focusedKey.exists {
            remote.press(.down)
            _ = focusedKey.waitForExistence(timeout: 2)
        }
        field.typeText("sample")
        let artist = row("artist-sample-artist", in: app)
        XCTAssertTrue(artist.waitForExistence(timeout: 10))
        // Apple TV can't open YouTube, so it has no videos to find.
        XCTAssertFalse(element("video-video-0", in: app).exists)
        press(.down, untilFocusIsOn: artist, times: 4)
        screenshot("Search", app)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        remote.press(.menu)
        waitForFocus(on: artist)
        // It was added after the places had loaded, so only the search has it.
        let place = row("place-corner-pizza", in: app)
        press(.down, untilFocusIsOn: place, times: 4)
        remote.press(.select)
        waitForFocus(on: element("place-detail", in: app))
        screenshot("Place from Search", app)
        remote.press(.menu)
        waitForFocus(on: place)
        press(.down, untilFocusIsOn: row("search-all-shows", in: app), times: 8)
        screenshot("Search Scrolled", app)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["sample"].waitForExistence(timeout: 10))
        press(.down, untilFocusIsOn: row("load-more", in: app), times: 6)
        screenshot("Search Results", app)
    }

    @MainActor
    func testEmptyYearKeepsTheFilterAndCanReturnToTheMostRecentYear() {
        let app = launch(scenario: "emptyYear")
        select("History", in: app)
        press(.down, untilFocusIsOn: row("show-show-2025-0", in: app))
        let filter = app.buttons["year-filter"]
        press(.up, untilFocusIsOn: filter)
        remote.press(.select)
        press(.down, untilFocusIsOn: menuItem("2019", in: app), times: 4)
        // The history goes a year at a time, so it never loads every show at once.
        XCTAssertFalse(menuItem("All Years", in: app).exists)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["No shows."].waitForExistence(timeout: 10))
        waitForFocus(on: filter)
        screenshot("Empty Year", app)
        remote.press(.select)
        press(.up, untilFocusIsOn: menuItem("2025", in: app), times: 4)
        remote.press(.select)
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
    }

    @MainActor
    func testHistoryCanLoadEveryPage() {
        let app = launch()
        select("History", in: app)
        let loadMore = row("load-more", in: app)
        press(.down, untilFocusIsOn: loadMore, times: 6)
        screenshot("History", app)
        remote.press(.select)
        XCTAssertTrue(element("show-show-2025-3", in: app).waitForExistence(timeout: 10))
        waitForFocus(on: loadMore)
        remote.press(.select)
        XCTAssertTrue(element("show-show-2025-4", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(loadMore.waitForNonExistence(timeout: 10))
    }

    @MainActor
    func testPlaybackAddsNowPlayingAndTheRemoteControlsIt() {
        let app = launch()
        XCTAssertFalse(app.buttons["Now Playing"].exists)
        select("Podcast", in: app)
        press(.down, untilFocusIsOn: row("podcast-podcast-0", in: app))
        remote.press(.select)
        let playPause = app.buttons["episode-play-pause"]
        waitForFocus(on: playPause)
        remote.press(.select)
        waitForLabel("Pause", of: playPause)
        XCTAssertTrue(app.buttons["Now Playing"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.progressIndicators["Playback Position"].waitForExistence(timeout: 10))
        screenshot("Episode", app)

        remote.press(.playPause)
        waitForLabel("Play", of: playPause)
        remote.press(.playPause)
        waitForLabel("Pause", of: playPause)

        remote.press(.menu)
        press(.up, untilFocusIsOn: app.buttons["Podcast"])
        select("Now Playing", in: app)
        let stop = app.buttons["stop-playback"]
        XCTAssertTrue(stop.waitForExistence(timeout: 10))
        screenshot("Now Playing", app)
        press(.down, untilFocusIsOn: stop, times: 4)
        remote.press(.select)
        XCTAssertTrue(app.buttons["Now Playing"].waitForNonExistence(timeout: 10))
        XCTAssertTrue(element("podcast-podcast-0", in: app).waitForExistence(timeout: 10))
    }

    @MainActor
    func testAPageThatFailsToLoadCanBeRetried() {
        let app = launch(scenario: "failRefresh")
        press(.down, untilFocusIsOn: row("load-more", in: app), times: 6)
        remote.press(.select)
        let retry = app.buttons["retry-load"]
        XCTAssertTrue(retry.waitForExistence(timeout: 10))
        XCTAssertTrue(element("show-show-2025-0", in: app).exists)
        screenshot("Failed Page", app)
        press(.down, untilFocusIsOn: retry, times: 4)
        screenshot("Failed Page, Retry", app)
        remote.press(.select)
        XCTAssertTrue(element("show-show-2025-2", in: app).waitForExistence(timeout: 10))
        XCTAssertFalse(retry.exists)
    }

    @MainActor
    func testEpisodeWithoutAudioHasNoPlayButton() {
        let app = launch()
        select("Podcast", in: app)
        press(.down, untilFocusIsOn: row("podcast-podcast-1", in: app), times: 4)
        remote.press(.select)
        XCTAssertTrue(app.staticTexts["Audio is unavailable for this episode."].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["episode-play-pause"].exists)
    }

    @MainActor
    func testAlbumPostCanScrollFromTheCoverToTheNextBlock() {
        let app = launch()
        select("Posts", in: app)
        press(.down, untilFocusIsOn: row("post-post-1", in: app), times: 4)
        remote.press(.select)
        waitForFocus(on: element("post-block-0", in: app))
        XCTAssertTrue(element("post-block-0", in: app).label.contains("Side Two"))
        screenshot("Album Post", app)
        remote.press(.down)
        waitForFocus(on: element("post-block-1", in: app))
    }

    @MainActor
    func testPostScrollsThroughEveryBlock() {
        let app = launch()
        select("Posts", in: app)
        press(.down, untilFocusIsOn: row("post-post-0", in: app))
        remote.press(.select)
        waitForFocus(on: element("post-block-0", in: app))
        screenshot("Post", app)
        press(.down, untilFocusIsOn: element("post-block-4", in: app), times: 8)
        XCTAssertTrue(app.staticTexts["side A\nside B"].exists)
        screenshot("Post Scrolled", app)
        press(.down, untilFocusIsOn: element("post-block-6", in: app), times: 4)
        XCTAssertTrue(app.staticTexts["2. The encore"].exists)
        XCTAssertTrue(app.staticTexts["Tape"].exists)
        XCTAssertTrue(app.staticTexts["Original pressing"].exists)
        screenshot("Post Lists", app)
    }

    @MainActor
    func testSettingsChooseTheLanguage() {
        let app = launch()
        select("Settings", in: app)
        // Focus comes down from the tabs to the first choice, and on down the list.
        press(.down, untilFocusIsOn: row("language-es", in: app), times: 8)
        remote.press(.select)
        // The tabs and the list are in Spanish at once, and focus stays on the choice.
        XCTAssertTrue(app.buttons["Configuración"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Idioma"].waitForExistence(timeout: 10))
        waitForFocus(on: row("language-es", in: app))
        XCTAssertTrue(element("language-es", in: app).isSelected)
        screenshot("Spanish Settings", app)
        // The other tabs' screens are drawn again in it, dates and all.
        press(.up, untilFocusIsOn: app.buttons["Configuración"], times: 8)
        select("Historial", in: app, among: Self.spanishTabs)
        XCTAssertTrue(app.staticTexts["Noviembre de 2025"].waitForExistence(timeout: 10))
        screenshot("Spanish History", app)
        select("Configuración", in: app, among: Self.spanishTabs)
        press(.down, untilFocusIsOn: row("language-system", in: app), times: 8)
        remote.press(.select)
        XCTAssertTrue(app.buttons["Settings"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testSettingsChooseTheAppearance() {
        let app = launch()
        select("Settings", in: app)
        let devices = isDark(app)
        // Focus comes down from the tabs to the first choice, System, which is over Light, which is over Dark.
        let choices = ["appearance-system", "appearance-light", "appearance-dark"]
        var focused = 0
        press(.down, untilFocusIsOn: row(choices[focused], in: app))
        func choose(_ choice: Int) {
            press(choice > focused ? .down : .up, untilFocusIsOn: row(choices[choice], in: app))
            focused = choice
            remote.press(.select)
        }
        // The device's own appearance first, so that "System" afterwards has the other one to come back from.
        for dark in [devices, !devices] {
            choose(dark ? 2 : 1)
            waitUntil("the screen is \(dark ? "dark" : "light")") { self.isDark(app) == dark }
            screenshot(dark ? "Dark Settings" : "Light Settings", app)
        }
        choose(0)
        waitUntil("the screen is as the device is") { self.isDark(app) == devices }
    }

    @MainActor
    private func launch(scenario: String = "normal") -> XCUIApplication {
        let app = launchApp(scenario: scenario)
        XCTAssertTrue(app.buttons["Shows"].waitForExistence(timeout: 20))
        return app
    }

    private static let tabs = ["Shows", "Podcast", "Posts", "Places", "History", "Stats", "Search", "Settings", "Now Playing"]
    private static let spanishTabs = [
        "Conciertos", "Podcast", "Artículos", "Lugares", "Historial", "Estadísticas", "Buscar", "Configuración", "Reproduciendo",
    ]

    /// Focus starts in the tab bar, and moving it across the tabs selects them.
    @MainActor
    private func select(_ tab: String, in app: XCUIApplication, among names: [String] = tabs) {
        let tabs = names.filter { app.buttons[$0].exists }
        let target = app.buttons[tab]
        guard let index = tabs.firstIndex(of: tab) else { return XCTFail("No \(tab) tab") }
        for _ in tabs.indices where !target.hasFocus {
            let current = tabs.firstIndex { app.buttons[$0].hasFocus } ?? 0
            remote.press(index > current ? .right : .left)
            _ = focusArrives(on: target, within: 2)
        }
        XCTAssertTrue(target.hasFocus, "\(tab) didn't get focus")
    }

    /// In a list, the cell takes focus rather than the link or button in it.
    @MainActor
    private func row(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
        app.cells.containing(.any, identifier: identifier).firstMatch
    }

    @MainActor
    private func menuItem(_ title: String, in app: XCUIApplication) -> XCUIElement {
        app.cells.containing(NSPredicate(format: "label == %@", title)).firstMatch
    }

    /// A menu takes focus in a container in front of its button, with the same frame.
    @MainActor
    private func hasFocus(_ element: XCUIElement) -> Bool {
        guard element.exists else { return false }
        if element.hasFocus { return true }
        let focused = XCUIApplication().descendants(matching: .any).matching(NSPredicate(format: "hasFocus == true")).firstMatch
        return focused.exists && focused.frame == element.frame
    }

    @MainActor
    private func waitForFocus(on element: XCUIElement, timeout: TimeInterval = 10, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(focusArrives(on: element, within: timeout), "\(element) didn't get focus", file: file, line: line)
    }

    @MainActor
    private func focusArrives(on element: XCUIElement, within timeout: TimeInterval) -> Bool {
        let deadline = Date.now.addingTimeInterval(timeout)
        while !hasFocus(element) {
            guard Date.now < deadline else { return false }
            RunLoop.current.run(until: .now.addingTimeInterval(0.2))
        }
        return true
    }

    /// A press can be lost while an animation is still running, so press until the focus moves.
    @MainActor
    private func press(
        _ button: XCUIRemote.Button,
        untilFocusIsOn element: XCUIElement,
        times: Int = 3,
        interval: TimeInterval = 2,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        XCTAssertTrue(element.waitForExistence(timeout: 10), "\(element) doesn't exist", file: file, line: line)
        for _ in 0..<times where !hasFocus(element) {
            remote.press(button)
            _ = focusArrives(on: element, within: interval)
        }
        XCTAssertTrue(hasFocus(element), "\(element) didn't get focus", file: file, line: line)
    }

    @MainActor
    private func waitForLabel(_ label: String, of element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        let matches = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", label), object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [matches], timeout: 10), .completed, "\(element) isn't \(label)", file: file, line: line)
    }
}
#endif
