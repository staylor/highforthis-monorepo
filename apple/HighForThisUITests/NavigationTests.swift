import XCTest

#if os(iOS)
final class NavigationTests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    @MainActor
    func testShowArtistAndVenueNavigation() {
        let app = launch()
        openHistory(in: app)
        // The shows are headed by their month in New York.
        XCTAssertTrue(app.staticTexts["November 2025"].waitForExistence(timeout: 10))
        tap(element("show-show-2025-0", in: app))
        // A show's page links to where it's sold.
        XCTAssertTrue(element("event-website", in: app).waitForExistence(timeout: 10))
        screenshot("Show", app)
        tap(element("artist-sample-artist", in: app))
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        // The show this came from is among the artist's shows, and isn't drawn as the selected one, which on iPad
        // was a pink row with its words in the same pink.
        let cameFrom = app.cells.containing(.any, identifier: "show-show-2025-0").firstMatch
        XCTAssertTrue(cameFrom.waitForExistence(timeout: 10))
        XCTAssertFalse(cameFrom.isSelected)
        // An artist's shows say where they were, rather than the artist's name again.
        let artistsShow = element("show-show-2025-0", in: app)
        XCTAssertTrue(artistsShow.label.contains("Sample Hall"), artistsShow.label)
        XCTAssertFalse(artistsShow.label.contains("Evening Set"), artistsShow.label)
        screenshot("Artist", app)
        back(app)
        tap(element("venue-sample-hall", in: app))
        XCTAssertTrue(app.buttons["venue-map"].waitForExistence(timeout: 10))
        // A venue's shows say who played, but not where.
        let venuesShow = element("show-show-2025-0", in: app)
        scroll(to: venuesShow, in: app)
        XCTAssertTrue(venuesShow.label.contains("Evening Set"), venuesShow.label)
        XCTAssertFalse(venuesShow.label.contains("Sample Hall"), venuesShow.label)
        screenshot("Venue", app)
    }

    @MainActor
    func testAnArtistsHistorySaysWhoseItIs() {
        let app = launch()
        openHistory(in: app)
        tap(element("show-show-2025-0", in: app))
        tap(element("artist-sample-artist", in: app))
        let viewAll = element("view-all-history", in: app)
        scroll(to: viewAll, in: app)
        tap(viewAll)
        // The History tab's title is the same, so the list opens with whose shows these are, under which shows they are.
        XCTAssertTrue(app.staticTexts["Sample Artist"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label ==[c] %@", "Show History")).firstMatch.exists)
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
        screenshot("Artist History", app)
    }

    @MainActor
    func testStatsRankTheArtistsAndVenuesAndLinkToThem() {
        let app = launch()
        openStats(in: app)
        XCTAssertTrue(app.staticTexts["Most Seen"].waitForExistence(timeout: 10))
        // Past the leaderboard, everyone else is billed by how many shows they had.
        XCTAssertTrue(element("stats-artist-24", in: app).exists)
        screenshot("Stats", app)
        tap(element("stats-sample-artist", in: app))
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        back(app)
        tap(app.buttons["Venues"])
        XCTAssertTrue(app.staticTexts["Most Visited"].waitForExistence(timeout: 10))
        tap(element("stats-sample-hall", in: app))
        XCTAssertTrue(app.buttons["venue-map"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testSearchFindsEveryKindAndKeepsItsResults() {
        let app = launch()
        search(for: "sample", in: app)
        let artist = element("artist-sample-artist", in: app)
        XCTAssertTrue(artist.waitForExistence(timeout: 10))
        screenshot("Search", app)
        tap(artist)
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        back(app)
        // What it found is still there, and so is what was typed.
        XCTAssertTrue(element("venue-sample-hall", in: app).waitForExistence(timeout: 10))
        XCTAssertEqual(searchField(in: app).value as? String, "sample")
        // There are six shows, and room for four of them.
        let viewAll = element("search-all-shows", in: app)
        for _ in 0..<4 where !viewAll.isHittable { app.swipeUp(velocity: .slow) }
        XCTAssertFalse(element("search-all-artists", in: app).exists)
        screenshot("Search Scrolled", app)
        tap(viewAll)
        XCTAssertTrue(app.staticTexts["sample"].waitForExistence(timeout: 10))
        tap(app.buttons["load-more"])
        tap(app.buttons["load-more"])
        XCTAssertTrue(element("show-show-2025-5", in: app).waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["load-more"].exists)
        screenshot("Search Results", app)
    }

    /// The places' tab hasn't been open, so nothing has loaded them but the search.
    @MainActor
    func testSearchOpensAPlaceOverItsResults() {
        let app = launch()
        search(for: "sample", in: app)
        XCTAssertTrue(element("artist-sample-artist", in: app).waitForExistence(timeout: 10))
        putAwayKeyboard(app)
        tap(element("place-corner-pizza", in: app))
        XCTAssertTrue(app.staticTexts["Get the square slice."].waitForExistence(timeout: 10))
        XCTAssertTrue(element("place-open-in-maps", in: app).exists)
        screenshot("Place from Search", app)
        tap(app.buttons["Done"])
        XCTAssertTrue(element("place-sheet", in: app).waitForNonExistence(timeout: 10))
        XCTAssertEqual(searchField(in: app).value as? String, "sample")
    }

    @MainActor
    func testSearchSaysWhenNothingMatches() {
        let app = launch()
        search(for: "sampel", in: app)
        // A misspelling finds the names most like it, and says so.
        XCTAssertTrue(element("search-closest", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(element("artist-sample-artist", in: app).exists)
        screenshot("Closest Names", app)
        putAwayKeyboard(app)
        auditAccessibility("Closest Names", in: app)
        let field = searchField(in: app)
        field.tap()
        field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 6))
        XCTAssertTrue(app.staticTexts["Find an artist, a venue, a restaurant, a city or a year."].waitForExistence(timeout: 10))
        field.typeText("nothing")
        let message = "Nothing found for “nothing”. Try an artist, a venue, a restaurant, a city or a year."
        XCTAssertTrue(app.staticTexts[message].waitForExistence(timeout: 10))
        screenshot("Nothing Found", app)
        putAwayKeyboard(app)
        auditAccessibility("Nothing Found", in: app)
    }

    @MainActor
    func testASearchThatFailsCanRetry() {
        let app = launch(scenario: "failSearchOnce")
        search(for: "sample", in: app)
        tap(app.buttons["retry-load"])
        XCTAssertTrue(element("artist-sample-artist", in: app).waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["retry-load"].exists)
    }

    @MainActor
    func testSearchStaysUsableAtAccessibilityTextSizes() {
        let app = launch(largeText: true, dark: true)
        search(for: "sample", in: app)
        let artist = element("artist-sample-artist", in: app)
        XCTAssertTrue(artist.waitForExistence(timeout: 10))
        putAwayKeyboard(app)
        auditAccessibility("Dark Large Text Search", in: app)
        screenshot("Large Text Search", app)
        tap(artist)
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testHistoryCanLoadEveryPage() {
        let app = launch()
        openHistory(in: app)
        tap(app.buttons["load-more"])
        tap(app.buttons["load-more"])
        XCTAssertTrue(element("show-show-2025-4", in: app).waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["load-more"].exists)
    }

    @MainActor
    func testEmptyYearKeepsTheFilterAndCanReturnToTheMostRecentYear() {
        let app = launch(scenario: "emptyYear")
        openHistory(in: app)
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
        tap(app.buttons["year-filter"])
        // The history goes a year at a time, so it never loads every show at once.
        XCTAssertFalse(app.buttons["All Years"].exists)
        tap(app.buttons["2019"])
        XCTAssertTrue(app.staticTexts["No shows."].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["year-filter"].exists)
        tap(app.buttons["year-filter"])
        tap(app.buttons["2025"])
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
    }

    @MainActor
    func testNetworkFailureCanRetry() {
        let app = launch(scenario: "failOnce")
        tap(app.buttons["retry-load"])
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["retry-load"].exists)
    }

    @MainActor
    func testPlayerStaysAvailableAcrossTabsAndCanBeStopped() {
        let app = launch()
        select("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        tap(app.buttons["episode-play-pause"])
        XCTAssertTrue(app.buttons["player-play-pause"].waitForExistence(timeout: 10))
        select("Videos", in: app)
        let pause = app.buttons["player-play-pause"]
        let tabBar = app.tabBars.firstMatch
        if tabBar.exists, tabBar.frame.minY > app.frame.midY {
            XCTAssertLessThanOrEqual(pause.frame.maxY, tabBar.frame.minY)
        }
        XCTAssertEqual(pause.label, "Pause")
        pause.tap()
        XCTAssertEqual(pause.label, "Play")
        tap(app.buttons["open-player"])
        XCTAssertTrue(app.navigationBars["Now Playing"].waitForExistence(timeout: 10))
        screenshot("Now Playing", app)
        tap(app.buttons["stop-playback"])
        XCTAssertTrue(pause.waitForNonExistence(timeout: 10))
        XCTAssertTrue(element("video-video-0", in: app).exists)
    }

    @MainActor
    func testEpisodeShowsItsPosition() {
        let app = launch()
        select("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        tap(app.buttons["episode-play-pause"])
        // The slider comes once the length of the episode, two minutes, is known, and follows it as it plays.
        let position = app.sliders["Playback Position"]
        XCTAssertTrue(position.waitForExistence(timeout: 10))
        waitUntil("the position moves") { seconds(position) > 0 }
        tap(app.buttons["episode-play-pause"])
        let paused = seconds(position)
        tap(app.buttons["Forward 15 Seconds"])
        waitUntil("the position is 15 seconds later") { seconds(position) == paused + 15 }
    }

    @MainActor
    func testEpisodeGoesWhereItsSliderIsLeft() {
        let app = launch()
        select("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        tap(app.buttons["episode-play-pause"])
        let position = app.sliders["Playback Position"]
        XCTAssertTrue(position.waitForExistence(timeout: 10))
        position.adjust(toNormalizedSliderPosition: 0.5)
        waitUntil("the position is near the middle") { (45...75).contains(seconds(position)) }
        // It plays on from there, so the player went where the slider did.
        let middle = seconds(position)
        waitUntil("the position moves on from the middle") { seconds(position) > middle }
        tap(app.buttons["episode-play-pause"])
        let paused = seconds(position)
        tap(app.buttons["Forward 15 Seconds"])
        waitUntil("the position is 15 seconds later") { seconds(position) == paused + 15 }
    }

    @MainActor
    func testClosingNowPlayingKeepsThePositionChosenOnItsSlider() {
        let app = launch()
        select("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        tap(app.buttons["episode-play-pause"])
        select("Videos", in: app)
        tap(app.buttons["open-player"])
        let position = app.sliders["Playback Position"]
        XCTAssertTrue(position.waitForExistence(timeout: 10))
        position.adjust(toNormalizedSliderPosition: 0.5)
        app.buttons["Done"].tap()
        XCTAssertTrue(position.waitForNonExistence(timeout: 10))

        tap(app.buttons["open-player"])
        XCTAssertTrue(position.waitForExistence(timeout: 10))
        waitUntil("playback continues near the middle") { (45...80).contains(seconds(position)) }
    }

    /// The minutes and seconds a position says, such as 1:05, in seconds.
    @MainActor
    private func seconds(_ position: XCUIElement) -> Int {
        (position.value as? String ?? "").split(separator: ":").reduce(0) { $0 * 60 + (Int($1) ?? 0) }
    }

    @MainActor
    func testEpisodeWithoutAudioHasNoPlayButton() {
        let app = launch()
        select("Podcast", in: app)
        tap(element("podcast-podcast-1", in: app))
        XCTAssertTrue(app.staticTexts["Audio is unavailable for this episode."].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["episode-play-pause"].exists)
    }

    @MainActor
    func testPlaybackFailureIsVisible() {
        let app = launch(scenario: "brokenAudio")
        select("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        tap(app.buttons["episode-play-pause"])
        XCTAssertTrue(element("playback-error", in: app).waitForExistence(timeout: 15))
        XCTAssertEqual(app.buttons["episode-play-pause"].label, "Play")
        screenshot("Playback Failure", app)
    }

    @MainActor
    func testAlbumPostShowsItsTitleAndMusicLink() {
        let app = launch(largeText: true, dark: true)
        select("Posts", in: app)
        tap(element("post-post-1", in: app))
        XCTAssertTrue(app.staticTexts["The Quartet – Side Two"].waitForExistence(timeout: 10))
        let link = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "Listen on Apple Music")).firstMatch
        for _ in 0..<4 where !link.isHittable { app.swipeUp() }
        XCTAssertTrue(link.isHittable)
        screenshot("Album Post", app)
    }

    @MainActor
    func testPostRendersHeadingParagraphQuoteCodeAndLists() {
        let app = launch()
        select("Posts", in: app)
        tap(element("post-post-0", in: app))
        XCTAssertTrue(app.staticTexts["A second listen"].waitForExistence(timeout: 10))
        app.swipeUp()
        XCTAssertTrue(app.staticTexts["Music brings people together."].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["side A\nside B"].exists)
        screenshot("Post", app)
        app.swipeUp()
        // VoiceOver reads a numbered item's number with it
        XCTAssertTrue(app.staticTexts["2. The encore"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Tape"].exists)
        // and the list indented under an item
        XCTAssertTrue(app.staticTexts["Original pressing"].exists)
        screenshot("Post Lists", app)
    }

    @MainActor
    func testAccessibilityTextAndDarkAppearanceKeepNavigationUsable() {
        let app = launch(largeText: true, dark: true)
        select("Videos", in: app)
        XCTAssertTrue(element("video-video-0", in: app).waitForExistence(timeout: 10))
        auditAccessibility("Dark Large Text Videos", in: app)
        screenshot("Large Text Videos", app)
        select("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        // Play is over the episode's notes, so it's on screen without scrolling, at this text size too.
        let play = app.buttons["episode-play-pause"]
        XCTAssertTrue(play.waitForExistence(timeout: 10))
        XCTAssertTrue(play.isHittable)
        auditAccessibility("Dark Large Text PodcastDetail", in: app)
        play.tap()
        XCTAssertTrue(app.buttons["open-player"].waitForExistence(timeout: 10))
        app.swipeUp()
        screenshot("Large Text Episode", app)
    }

    @MainActor
    func testStatsStayUsableAtAccessibilityTextSizes() {
        let app = launch(largeText: true, dark: true)
        openStats(in: app)
        let leader = element("stats-sample-artist", in: app)
        XCTAssertTrue(leader.waitForExistence(timeout: 10))
        auditAccessibility("Dark Large Text Stats", in: app)
        screenshot("Large Text Stats", app)
        app.swipeUp()
        screenshot("Large Text Stats Scrolled", app)
        tap(leader)
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        screenshot("Large Text Artist", app)
    }

    @MainActor
    func testSettingsChooseTheLanguage() {
        let app = launch()
        XCTAssertTrue(app.staticTexts["November 2025"].waitForExistence(timeout: 10))
        choose("Español", in: app)
        // The screen's title, its dates and the tabs are in Spanish at once, on the same screen.
        XCTAssertTrue(app.staticTexts["Conciertos recomendados"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Noviembre de 2025"].waitForExistence(timeout: 10))
        screenshot("Spanish", app)
        select("Podcast", in: app)
        XCTAssertTrue(app.staticTexts["Episodios del podcast"].waitForExistence(timeout: 10))
        // "System" is the language the test opened the app in. The appearance's System comes before the language's.
        choose("Sistema", in: app, match: 1)
        XCTAssertTrue(app.staticTexts["Podcast Episodes"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testChangingLanguageKeepsTheSelectedYear() {
        let app = launch()
        // A phone's history is over the shows, where there are no settings.
        select("Videos", in: app)
        tap(app.buttons["year-filter"])
        tap(app.buttons["2019"])
        XCTAssertTrue(element("video-video-0", in: app).waitForExistence(timeout: 10))
        choose("Español", in: app)
        XCTAssertTrue(app.buttons["Conciertos"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertEqual(app.buttons["year-filter"].value as? String, "2019")
    }

    @MainActor
    func testSettingsChooseTheAppearance() {
        let app = launch()
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        let devices = isDark(app)
        // The device's own appearance first, so that "System" afterwards has the other one to come back from.
        for dark in [devices, !devices] {
            choose(dark ? "Dark" : "Light", in: app)
            waitUntil("the screen is \(dark ? "dark" : "light")") { self.isDark(app) == dark }
            screenshot(dark ? "Dark" : "Light", app)
        }
        choose("System", in: app)
        waitUntil("the screen is as the device is") { self.isDark(app) == devices }
    }

    @MainActor
    func testUniversalLinksOpenDetailScreensAndTabs() {
        let artistApp = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/es/artist/sample-artist"])
        XCTAssertTrue(artistApp.staticTexts["Sample Artist"].waitForExistence(timeout: 10))
        XCTAssertTrue(artistApp.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        back(artistApp)
        XCTAssertTrue(element("show-show-2025-0", in: artistApp).waitForExistence(timeout: 10))

        let postApp = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/post/post-0"])
        XCTAssertTrue(postApp.staticTexts["A second listen"].waitForExistence(timeout: 10))
        back(postApp)
        XCTAssertTrue(element("post-post-0", in: postApp).waitForExistence(timeout: 10))

        let statsApp = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/fr/shows/stats/artist"])
        XCTAssertTrue(statsApp.staticTexts["Most Seen"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testUniversalLinksKeepTheYearAndTheStatsTheyName() {
        let historyApp = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/shows/history/2019"])
        XCTAssertTrue(element("show-show-2019-0", in: historyApp).waitForExistence(timeout: 10))
        // The menu has the other years too, though the link opened the list on one.
        tap(historyApp.buttons["year-filter"])
        tap(historyApp.buttons["2025"])
        XCTAssertTrue(element("show-show-2025-0", in: historyApp).waitForExistence(timeout: 10))

        let videosApp = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/es/videos/2019"])
        XCTAssertTrue(element("video-video-0", in: videosApp).waitForExistence(timeout: 10))
        XCTAssertEqual(videosApp.buttons["year-filter"].value as? String, "2019")

        let statsApp = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/shows/stats/venue"])
        XCTAssertTrue(statsApp.staticTexts["Most Visited"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testPlacesAreBrowsedByCuisineAndNeighborhood() {
        let app = launch()
        select("Places", in: app)
        XCTAssertTrue(element("places-map", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["View All 6 Places"].exists || app.buttons["View All 6 Places"].exists)
        screenshot("Places", app)
        auditAccessibility("Places", in: app)

        // The bars have no cuisines.
        tap(app.buttons["Drinks"])
        XCTAssertTrue(element("cuisine-pizza", in: app).waitForNonExistence(timeout: 10))
        XCTAssertTrue(element("neighborhood-williamsburg", in: app).exists)
        tap(app.buttons["All"])

        tap(element("cuisine-pizza", in: app))
        XCTAssertTrue(app.staticTexts["2 places"].waitForExistence(timeout: 10))
        screenshot("Pizza", app)
        auditAccessibility("Pizza", in: app)
        // A menu has only what the other one leaves.
        tap(element("filter-neighborhood", in: app))
        XCTAssertTrue(app.buttons["Williamsburg"].waitForExistence(timeout: 10))
        tap(app.buttons["Bushwick"])
        XCTAssertTrue(app.staticTexts["1 place"].waitForExistence(timeout: 10))
        XCTAssertTrue(element("place-second-slice", in: app).exists)
        XCTAssertFalse(element("place-corner-pizza", in: app).exists)

        tap(app.buttons["clear-filters"])
        // Those without a neighborhood are last.
        let last = element("place-old-bar", in: app)
        scroll(to: last, in: app)
        XCTAssertTrue(app.staticTexts["Elsewhere"].exists)
        XCTAssertTrue(last.exists)
        back(app)
        XCTAssertTrue(element("place-kind", in: app).waitForExistence(timeout: 10))
    }

    @MainActor
    func testAPlaceOpensFromItsRowWithWhatThereIsToSay() {
        // On iPad, check the tinted links against the lighter background of a dark sheet.
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        let app = launchApp(environment: [
            "UI_TEST_OPEN_URL": "https://highforthis.com/es/places?view=all",
            "UI_TEST_DARK": isPad ? "1" : "0",
        ])
        let pizza = element("place-corner-pizza", in: app)
        XCTAssertTrue(element("places-map", in: app).waitForExistence(timeout: 10))
        scroll(to: pizza, in: app)
        tap(pizza)
        XCTAssertTrue(app.staticTexts["Get the square slice."].waitForExistence(timeout: 10))
        XCTAssertTrue(element("place-open-in-maps", in: app).exists)
        XCTAssertTrue(element("place-website", in: app).exists)
        screenshot("Place", app)
        // At its full height an iPhone's covers the screen it's over. An iPad's never does.
        if !isPad {
            app.buttons["Sheet Grabber"].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                .press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.05)))
        }
        auditAccessibility("Place", in: app, behindSheet: isPad)
        tap(app.buttons["Done"])

        // This one has nothing but its name.
        let bar = element("place-old-bar", in: app)
        scroll(to: bar, in: app)
        tap(bar)
        XCTAssertTrue(app.buttons["Done"].waitForExistence(timeout: 10))
        XCTAssertFalse(element("place-open-in-maps", in: app).exists)
        XCTAssertFalse(element("place-website", in: app).exists)
    }

    /// The only pin is a little above the middle of the map, to leave room for its name.
    @MainActor
    func testAPinOpensItsPlace() {
        let app = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/places?neighborhood=bushwick&cuisine=pizza"])
        tapTheOnlyPin(in: app)
        XCTAssertTrue(element("place-open-in-maps", in: app).exists)
    }

    @MainActor
    func testAPlacesLinkClosesThePreviousPin() {
        let app = launchApp(environment: [
            "UI_TEST_OPEN_URL": "https://highforthis.com/places/drinks",
            "UI_TEST_NEXT_URL": "https://highforthis.com/places/eats",
        ])
        tapTheOnlyPin(in: app)
        tap(app.buttons["open-test-link"])
        XCTAssertTrue(app.buttons["Done"].waitForNonExistence(timeout: 5))
        XCTAssertTrue(element("cuisine-pizza", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["Eats"].isSelected)
    }

    /// However close the map came, these would still be one pin.
    @MainActor
    func testAPinOfPlacesAtOneSpotOpensThemAll() {
        let app = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/places?neighborhood=williamsburg"])
        tapTheOnlyPin(in: app)
        XCTAssertFalse(element("place-open-in-maps", in: app).exists)
        screenshot("Places at One Spot", app)
        let sheet = element("place-sheet", in: app)
        tap(sheet.descendants(matching: .any).matching(identifier: "place-noodle-room").firstMatch)
        XCTAssertTrue(element("place-open-in-maps", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(sheet.staticTexts.matching(NSPredicate(format: "label ==[c] %@", "Noodle Room")).firstMatch.exists)
    }

    /// The history and the stats are tabs only where there's room for them.
    @MainActor
    func testHistoryAndStatsStayOpenAsAnIPadWindowNarrowsAndWidens() throws {
        guard UIDevice.current.userInterfaceIdiom == .pad else { throw XCTSkip("Only an iPad's windows change size") }
        let app = launch()
        // A window keeps its size from one launch to the next.
        let full = CGRect(origin: .zero, size: XCUIScreen.main.screenshot().image.size)
        let window = app.windows.firstMatch
        func widen() {
            if window.frame.maxX < full.maxX { dragCorner(of: window, in: app, to: CGPoint(x: full.maxX, y: full.maxY)) }
            if window.frame.minX > 0 { dragCorner(of: window, in: app, isLeft: true, to: CGPoint(x: 0, y: full.maxY)) }
        }
        func narrow() {
            dragCorner(of: window, in: app, to: CGPoint(x: 420, y: full.maxY - 100))
        }
        widen()
        defer { widen() }
        let show = app.buttons["show-history"]
        let filter = app.buttons["year-filter"]
        let subject = element("stats-subject", in: app)

        // The detail already open on Shows belongs under the disappearing tab.
        tap(element("show-show-2025-0", in: app))
        let detail = element("event-website", in: app)
        XCTAssertTrue(detail.waitForExistence(timeout: 10))
        select("History", in: app)
        tap(filter)
        tap(app.buttons["2019"])
        tap(element("show-show-2019-0", in: app))
        XCTAssertTrue(detail.waitForExistence(timeout: 10))
        narrow()
        guard window.frame.width < full.width - 100 else { throw XCTSkip("This iPad's apps are always the whole screen") }
        XCTAssertTrue(detail.waitForExistence(timeout: 10))
        screenshot("Show Narrow", app)
        back(app)
        XCTAssertTrue(element("show-show-2019-0", in: app).waitForExistence(timeout: 10))
        XCTAssertEqual(filter.value as? String, "2019")
        screenshot("History Narrow", app)

        // The stats over the history over the shows
        tap(app.buttons["show-stats"])
        XCTAssertTrue(subject.waitForExistence(timeout: 10))
        widen()
        XCTAssertEqual(window.frame.width, full.width, accuracy: 1)
        XCTAssertTrue(subject.waitForExistence(timeout: 10))
        screenshot("Stats Wide", app)
        back(app)
        XCTAssertTrue(filter.waitForExistence(timeout: 10))
        back(app)
        XCTAssertTrue(detail.waitForExistence(timeout: 10))
        back(app)
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
        XCTAssertFalse(show.exists)

        select("Stats", in: app)
        XCTAssertTrue(subject.waitForExistence(timeout: 10))
        tap(app.buttons["Venues"])
        tap(element("stats-sample-hall", in: app))
        XCTAssertTrue(app.buttons["venue-map"].waitForExistence(timeout: 10))
        narrow()
        XCTAssertTrue(app.buttons["venue-map"].waitForExistence(timeout: 10))
        back(app)
        XCTAssertTrue(app.staticTexts["Most Visited"].waitForExistence(timeout: 10))
        back(app)
        XCTAssertTrue(filter.waitForExistence(timeout: 10))
        back(app)
        XCTAssertTrue(show.waitForExistence(timeout: 10))

        widen()
        select("History", in: app)
        search(for: "sample", in: app)
        let artist = element("artist-sample-artist", in: app)
        XCTAssertTrue(artist.waitForExistence(timeout: 10))
        putAwayKeyboard(app)
        narrow()
        XCTAssertTrue(artist.waitForExistence(timeout: 10))
        XCTAssertEqual(searchField(in: app).value as? String, "sample")
    }

    /// There are places, but none of the kind that the list is of.
    @MainActor
    func testAListWithoutAnyPlacesOfItsKindSaysSo() {
        let app = launchApp(scenario: "noBars", environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/places/drinks?view=all"])
        XCTAssertTrue(app.navigationBars.staticTexts["Drinks"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["No places yet. Please check back soon."].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts.matching(identifier: "No places yet. Please check back soon.").count, 1)
        screenshot("No Drinks", app)
        back(app)
        XCTAssertTrue(element("place-kind", in: app).waitForExistence(timeout: 10))
    }

    /// Changes a window's size by one of its lower corners. The app's own frame has its size alone, not where it is.
    @MainActor
    private func dragCorner(of window: XCUIElement, in app: XCUIApplication, isLeft: Bool = false, to end: CGPoint) {
        let frame = window.frame
        let origin = app.coordinate(withNormalizedOffset: .zero)
        let corner = CGVector(dx: isLeft ? frame.minX + 12 : frame.maxX - 12, dy: frame.maxY - 12)
        origin.withOffset(corner)
            .press(
                forDuration: 0.2, thenDragTo: origin.withOffset(CGVector(dx: end.x, dy: end.y)), withVelocity: .slow,
                thenHoldForDuration: 0.3)
        RunLoop.current.run(until: .now.addingTimeInterval(1.5))
    }

    @MainActor
    private func tapTheOnlyPin(in app: XCUIApplication) {
        // In a list, the frame of `places-map` is its whole row, which on iPhone Duo goes on under the bars at the side. The map
        // in it is only where it's drawn.
        let map = element("places-map", in: app).maps.firstMatch
        XCTAssertTrue(map.waitForExistence(timeout: 10))
        waitUntil("the pin opens") {
            map.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).withOffset(CGVector(dx: 0, dy: -8)).tap()
            return app.buttons["Done"].waitForExistence(timeout: 2)
        }
    }

    @MainActor
    func testLinksToPlacesKeepTheKindAndForgetUnknownFilters() {
        let drinks = launchApp(environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/fr/places/drinks"])
        XCTAssertTrue(drinks.buttons["Drinks"].waitForExistence(timeout: 10))
        XCTAssertTrue(drinks.buttons["Drinks"].isSelected)

        let eats = launchApp(
            environment: ["UI_TEST_OPEN_URL": "https://highforthis.com/places/eats?cuisine=nope&neighborhood=williamsburg"])
        XCTAssertTrue(eats.staticTexts["2 places"].waitForExistence(timeout: 10))
        XCTAssertTrue(element("place-corner-pizza", in: eats).exists)
        XCTAssertFalse(element("place-night-bar", in: eats).exists)
    }

    @MainActor
    func testPlacesStayUsableAtAccessibilityTextSizesInTheDark() {
        let app = launch(largeText: true, dark: true)
        select("Places", in: app)
        let pizza = element("cuisine-pizza", in: app)
        scroll(to: pizza, in: app)
        screenshot("Places Large Text", app)
        for _ in 0..<4 where !pizza.isHittable { app.swipeUp(velocity: .slow) }
        tap(pizza)
        XCTAssertTrue(element("clear-filters", in: app).waitForExistence(timeout: 10))
        screenshot("Pizza Large Text", app)
    }

    @MainActor
    func testReturningToATabDoesNotReopenADismissedLink() throws {
        let link = "https://highforthis.com/post/post-0"
        let app = launchApp(environment: ["UI_TEST_NEXT_URL": link], opening: try XCTUnwrap(URL(string: link)))
        let heading = app.staticTexts["A second listen"]
        XCTAssertTrue(heading.waitForExistence(timeout: 10))
        back(app)
        let post = element("post-post-0", in: app)
        XCTAssertTrue(post.waitForExistence(timeout: 10))

        select("Videos", in: app)
        XCTAssertTrue(element("video-video-0", in: app).waitForExistence(timeout: 10))
        select("Posts", in: app)
        XCTAssertTrue(post.waitForExistence(timeout: 10))
        XCTAssertFalse(heading.exists)

        tap(app.buttons["open-test-link"])
        XCTAssertTrue(heading.waitForExistence(timeout: 10))
    }

    @MainActor
    func testALinkReplacesTheSameKindOfScreen() throws {
        let app = launchApp(
            environment: ["UI_TEST_NEXT_URL": "https://highforthis.com/shows/stats/venue"],
            opening: try XCTUnwrap(URL(string: "https://highforthis.com/shows/stats/artist"))
        )
        XCTAssertTrue(app.staticTexts["Most Seen"].waitForExistence(timeout: 10))
        // The stats are open on the artists, and stay open when the link to the venues' comes.
        tap(app.buttons["open-test-link"])
        XCTAssertTrue(app.staticTexts["Most Visited"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Most Seen"].exists)
    }

    @MainActor
    func testARefreshedTitleReachesTheBar() {
        let app = launch(scenario: "renamed")
        openHistory(in: app)
        tap(element("show-show-2025-0", in: app))
        XCTAssertTrue(element("event-website", in: app).waitForExistence(timeout: 10))
        XCTAssertTrue(app.navigationBars["Evening Set 1"].waitForExistence(timeout: 10))
        pullToRefresh(app.collectionViews.firstMatch)
        XCTAssertTrue(app.navigationBars["Renamed"].waitForExistence(timeout: 10))
    }

    // A show's page is a list, and a post's is a scroll view, whose refresh iOS 26.5 cancelled once it had begun.
    @MainActor
    func testAPostCanBePulledToRefresh() {
        let app = launch(scenario: "renamed")
        select("Posts", in: app)
        tap(element("post-post-0", in: app))
        XCTAssertTrue(app.staticTexts["A second listen"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["Renamed"].exists)
        pullToRefresh(app.scrollViews.firstMatch)
        XCTAssertTrue(app.staticTexts["Renamed"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testAFailedRefreshKeepsTheShowAndCanRetry() {
        let app = launch(scenario: "failRefresh")
        tap(element("show-show-2025-0", in: app))
        let website = element("event-website", in: app)
        XCTAssertTrue(website.waitForExistence(timeout: 10))
        pullToRefresh(app.collectionViews.firstMatch)
        let retry = app.buttons["retry-load"]
        XCTAssertTrue(retry.waitForExistence(timeout: 10))
        XCTAssertTrue(website.exists)
        auditAccessibility("Failed Refresh", in: app)
        screenshot("Failed Refresh", app)
        retry.tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 10))
        XCTAssertTrue(website.exists)
    }

    @MainActor
    private func pullToRefresh(_ view: XCUIElement) {
        view.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.3))
            .press(forDuration: 0.1, thenDragTo: view.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.9)))
    }

    @MainActor
    func testAccessibilityAuditAcrossScreens() {
        let app = launch()
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        auditAccessibility("Shows", in: app)

        openHistory(in: app)
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
        auditAccessibility("History", in: app)

        tap(element("show-show-2025-0", in: app))
        XCTAssertTrue(element("event-website", in: app).waitForExistence(timeout: 10))
        auditAccessibility("ShowDetail", in: app)

        tap(element("artist-sample-artist", in: app))
        XCTAssertTrue(app.staticTexts["Recommended Shows"].waitForExistence(timeout: 10))
        auditAccessibility("ArtistDetail", in: app)

        back(app)
        tap(element("venue-sample-hall", in: app))
        XCTAssertTrue(app.buttons["venue-map"].waitForExistence(timeout: 10))
        auditAccessibility("VenueDetail", in: app)

        openStats(in: app)
        XCTAssertTrue(app.staticTexts["Most Seen"].waitForExistence(timeout: 10))
        auditAccessibility("Stats", in: app)
        // Everyone after the leaders is further down, and an audit only sees what's on the screen.
        let lastArtist = element("stats-artist-24", in: app)
        for _ in 0..<8 where !lastArtist.isHittable { app.swipeUp() }
        XCTAssertTrue(lastArtist.isHittable)
        auditAccessibility("Stats, everyone else", in: app)

        select("Videos", in: app)
        XCTAssertTrue(element("video-video-0", in: app).waitForExistence(timeout: 10))
        auditAccessibility("Videos", in: app)

        select("Posts", in: app)
        XCTAssertTrue(element("post-post-0", in: app).waitForExistence(timeout: 10))
        auditAccessibility("Posts", in: app)
        tap(element("post-post-0", in: app))
        XCTAssertTrue(app.staticTexts["A second listen"].waitForExistence(timeout: 10))
        auditAccessibility("PostDetail", in: app)

        select("Podcast", in: app)
        XCTAssertTrue(element("podcast-podcast-0", in: app).waitForExistence(timeout: 10))
        auditAccessibility("Podcast", in: app)
        tap(element("podcast-podcast-0", in: app))
        XCTAssertTrue(app.buttons["episode-play-pause"].waitForExistence(timeout: 10))
        auditAccessibility("PodcastDetail", in: app)
    }

    /// Opens the menu in the bar of a tab's first screen and takes one of its choices: with `match`, the one that
    /// comes after others of the same name.
    @MainActor
    private func choose(_ choice: String, in app: XCUIApplication, match: Int = 0) {
        tap(app.buttons["settings"].firstMatch)
        XCTAssertTrue(app.buttons["Español"].waitForExistence(timeout: 10))
        screenshot("Settings", app)
        tap(app.buttons.matching(NSPredicate(format: "label == %@", choice)).element(boundBy: match))
    }

    @MainActor
    private func launch(scenario: String = "normal", largeText: Bool = false, dark: Bool = false) -> XCUIApplication {
        launchApp(
            scenario: scenario,
            arguments: largeText ? ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"] : [],
            environment: ["UI_TEST_DARK": dark ? "1" : "0"]
        )
    }

    @MainActor
    private func select(_ tab: String, in app: XCUIApplication) {
        let tabButton = app.tabBars.buttons[tab].firstMatch
        if tabButton.waitForExistence(timeout: 3) {
            tabButton.tap()
            return
        }
        // Where the tab bar can't fit every tab, as on an 11-inch iPad held upright, it pages them.
        let button = app.buttons[tab].firstMatch
        for page in ["Previous Page", "Next Page"] where !button.exists && app.buttons[page].exists {
            app.buttons[page].tap()
        }
        tap(button)
    }

    /// Shows links to History on iPhone and in a narrow iPad window. A wider window has a History tab.
    @MainActor
    private func openHistory(in app: XCUIApplication) {
        select("Shows", in: app)
        let link = app.buttons["show-history"]
        // What another tab's button opened over the shows is still there
        for _ in 0..<4 where !link.waitForExistence(timeout: 2) && app.buttons["BackButton"].firstMatch.exists { back(app) }
        if link.exists {
            link.tap()
        } else {
            select("History", in: app)
            // As is what the history opened in its own tab
            for _ in 0..<4 where !app.buttons["year-filter"].waitForExistence(timeout: 2) && app.buttons["BackButton"].firstMatch.exists {
                back(app)
            }
        }
        XCTAssertTrue(app.buttons["year-filter"].waitForExistence(timeout: 10))
    }

    /// History links to Stats on iPhone and in a narrow iPad window. A wider window has a Stats tab.
    @MainActor
    private func openStats(in app: XCUIApplication) {
        openHistory(in: app)
        let link = app.buttons["show-stats"]
        if link.waitForExistence(timeout: 3) {
            link.tap()
        } else {
            select("Stats", in: app)
        }
        XCTAssertTrue(element("stats-subject", in: app).waitForExistence(timeout: 10))
    }

    @MainActor
    private func search(for text: String, in app: XCUIApplication) {
        XCTAssertTrue(element("show-show-2025-0", in: app).waitForExistence(timeout: 10))
        tap(app.buttons["open-search"])
        let field = searchField(in: app)
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        // The button opens it ready to type in.
        if !app.keyboards.firstMatch.waitForExistence(timeout: 3) { field.tap() }
        field.typeText(text)
    }

    /// With the keyboard's Search key, which keeps the results. An audit would fail the keyboard's own suggestions.
    @MainActor
    private func putAwayKeyboard(_ app: XCUIApplication) {
        searchField(in: app).typeText("\n")
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 10))
    }

    @MainActor
    private func searchField(in app: XCUIApplication) -> XCUIElement {
        app.searchFields.firstMatch
    }

    /// A list makes its rows as they come into view, so swipe until the element's is there.
    @MainActor
    private func scroll(to element: XCUIElement, in app: XCUIApplication) {
        for _ in 0..<6 where !element.exists {
            app.swipeUp()
        }
    }

    @MainActor
    private func tap(_ element: XCUIElement) {
        XCTAssertTrue(element.waitForExistence(timeout: 10))
        element.tap()
    }

    // iPhone Duo puts the Back button in its vertical bar, outside the navigation bar.
    @MainActor
    private func back(_ app: XCUIApplication) {
        tap(app.buttons["BackButton"].firstMatch)
    }
}
#endif
