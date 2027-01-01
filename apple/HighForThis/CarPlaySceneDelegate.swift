#if os(iOS) && canImport(CarPlay)
import Apollo
import CarPlay
import HighForThisAPI
import Observation
import os
import UIKit

/// CarPlay lists the recommended shows, which open driving directions to their venues in Maps, the podcast episodes,
/// which play with the app's shared player, and the places by neighborhood and cuisine, which open directions too.
final class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate, CPSessionConfigurationDelegate {
    private weak var scene: CPTemplateApplicationScene?
    private var interfaceController: CPInterfaceController?
    private var sessionConfiguration: CPSessionConfiguration?
    /// Changes on every connect and disconnect, so observation started for an earlier connection stops.
    private var connection = 0
    private var playback: Task<Void, Never>?
    private var playbackFailed = false
    private let showFeed = Feeds.shows()
    private let podcastFeed = Feeds.podcasts()
    private let placeFeed = Feeds.places()
    private let player = PodcastPlayer.shared
    private let client = ApolloClient.highForThis
    private let settings = AppSettings.shared
    private var tabs: CPTabBarTemplate?
    private var shows = CarPlaySceneDelegate.makeShowsTemplate()
    private var episodes = CarPlaySceneDelegate.makeEpisodesTemplate()
    private var places = CarPlaySceneDelegate.makePlacesTemplate()
    /// The list of a neighborhood's or a cuisine's places currently open over the tabs, and what filled it so limit,
    /// feed, or language changes can rebuild it in place.
    private var openedPlaces: OpenedCarPlaces?
    private var isOpeningPlaces = false
    /// The shows list's rows, kept from one update of the list to the next while CarPlay is connected, so an update
    /// gives CarPlay the rows it already has, with the pictures they've been given, rather than new ones.
    private var showRows: [ShowRowKey: CPListItem] = [:]
    /// The shows' main artists' pictures, kept while CarPlay is connected.
    private var artwork: ImageCache<UIImage>?
    private var artworkPlaceholder: UIImage?
    /// How many of the car screen's pixels wide a row's picture is.
    private var artworkWidth = 0
    /// The rows in the shows list that are waiting for each picture.
    private var rowsAwaitingArtwork: [URL: [CPListItem]] = [:]
    private var artworkResend: Task<Void, Never>?
    /// The pictures of the places' and the cuisines' rows by their emoji, kept while CarPlay is connected.
    private var placePictures: [String: UIImage] = [:]

    func templateApplicationScene(
        _ templateApplicationScene: CPTemplateApplicationScene,
        didConnect interfaceController: CPInterfaceController
    ) {
        scene = templateApplicationScene
        self.interfaceController = interfaceController
        sessionConfiguration = CPSessionConfiguration(delegate: self)
        connection += 1
        openedPlaces = nil
        isOpeningPlaces = false
        shows = Self.makeShowsTemplate()
        episodes = Self.makeEpisodesTemplate()
        places = Self.makePlacesTemplate()
        // Only failures from here on are news to the driver.
        playbackFailed = player.error != nil
        // CarPlay asks for list images at its rows' image size and the car screen's scale, not the phone's.
        let imageSize = CPListItem.maximumImageSize
        let traits = interfaceController.carTraitCollection
        let scale = traits.displayScale
        artworkWidth = Int((max(imageSize.width, imageSize.height) * scale).rounded(.up))
        artwork = ImageCache { url in await CarPlayArtwork.circle(from: url, size: imageSize, scale: scale) }
        artworkPlaceholder = CarPlayArtwork.placeholder(size: imageSize, traits: traits)
        let tabs = CPTabBarTemplate(templates: [shows, episodes, places])
        self.tabs = tabs
        observe { $0.updateShows() }
        observe { $0.updateEpisodes() }
        observe { $0.updatePlaces() }
        observe { $0.alertPlaybackFailure() }
        Task {
            do {
                _ = try await interfaceController.setRootTemplate(tabs, animated: false)
            } catch {
                Logger.carPlay.error("Couldn't show the tabs: \(error.localizedDescription, privacy: .public)")
            }
        }
        // From the server: the app may not have been in use since the last drive, or for days
        Task { await showFeed.load(ShowFilter(kind: .upcoming), refresh: true) }
        Task { await podcastFeed.load(.all, refresh: true) }
        Task { await placeFeed.load(.all, refresh: true) }
    }

    func templateApplicationScene(
        _ templateApplicationScene: CPTemplateApplicationScene,
        didDisconnectInterfaceController interfaceController: CPInterfaceController
    ) {
        scene = nil
        self.interfaceController = nil
        sessionConfiguration?.delegate = nil
        sessionConfiguration = nil
        tabs = nil
        openedPlaces = nil
        isOpeningPlaces = false
        connection += 1
        playback?.cancel()
        playback = nil
        artwork?.removeAll()
        artwork = nil
        rowsAwaitingArtwork = [:]
        artworkResend?.cancel()
        artworkResend = nil
        // The next car's screen may have another scale, so its rows start again with pictures drawn for it.
        showRows = [:]
        placePictures = [:]
    }

    func sessionConfiguration(
        _ sessionConfiguration: CPSessionConfiguration,
        limitedUserInterfacesChanged limitedUserInterfaces: CPLimitableUserInterface
    ) {
        updatePlaces()
    }

    /// Runs `update` now and again whenever what it read changes, until this connection ends. Each list has its own
    /// observation, so a change to one doesn't rebuild the other.
    private func observe(_ update: @escaping @MainActor (CarPlaySceneDelegate) -> Void) {
        observe(update, connection: connection)
    }

    private func observe(_ update: @escaping @MainActor (CarPlaySceneDelegate) -> Void, connection: Int) {
        guard connection == self.connection else { return }
        withObservationTracking {
            update(self)
        } onChange: { [weak self] in
            Task { @MainActor in self?.observe(update, connection: connection) }
        }
    }

    private static func makeShowsTemplate() -> CPListTemplate {
        let template = CPListTemplate(title: String(inAppLanguage: .recommendedShows), sections: [])
        template.tabTitle = String(inAppLanguage: .shows)
        template.tabImage = UIImage(systemName: "calendar")
        return template
    }

    private static func makeEpisodesTemplate() -> CPListTemplate {
        let template = CPListTemplate(title: String(inAppLanguage: .podcastEpisodes), sections: [])
        template.tabTitle = String(inAppLanguage: .podcast)
        template.tabImage = UIImage(systemName: "mic.circle")
        return template
    }

    private static func makePlacesTemplate() -> CPListTemplate {
        let template = CPListTemplate(title: String(inAppLanguage: .places), sections: [])
        template.tabTitle = String(inAppLanguage: .places)
        template.tabImage = UIImage(systemName: "mappin.and.ellipse")
        return template
    }

    // MARK: - Shows

    private func updateShows() {
        _ = settings.locale
        let title = String(inAppLanguage: .recommendedShows)
        let replacedTemplate = shows.title != title
        if replacedTemplate {
            shows = Self.makeShowsTemplate()
        } else {
            shows.tabTitle = String(inAppLanguage: .shows)
        }
        rowsAwaitingArtwork = [:]
        let previousRows = showRows
        showRows = [:]
        let days = ShowDay.days(from: showFeed.items)
        let footer = footer(for: showFeed).map { [CPListSection(items: [$0])] } ?? []
        let sections: [CPListSection]
        if days.count + footer.count <= CPListTemplate.maximumSectionCount {
            sections = days.map { day in
                CPListSection(
                    items: day.shows.map { row(for: $0, dated: false, reusing: previousRows) },
                    header: day.date.formatted(.showDay),
                    sectionIndexTitle: nil
                )
            }
        } else {
            // Too many days for sections: each row carries its date instead.
            sections = [CPListSection(items: days.flatMap(\.shows).map { row(for: $0, dated: true, reusing: previousRows) })]
        }
        shows.updateSections(sections + footer)
        shows.emptyViewTitleVariants = [String(inAppLanguage: showFeed.hasLoaded ? .noRecommendedShows : .loading)]
        if replacedTemplate {
            tabs?.updateTemplates([shows, episodes, places])
        }
        fetchArtwork()
    }

    /// The show's row: the one the list already had for it, brought up to date, or a new one.
    private func row(for show: ShowList_show, dated: Bool, reusing previousRows: [ShowRowKey: CPListItem]) -> CPListItem {
        let key = ShowRowKey(id: show.id, dated: dated)
        let venue = show.venue.name
        let detail = dated ? String(inAppLanguage: .dateAndVenue(show.venueDay.formatted(.showDay), venue)) : venue
        let item: CPListItem
        if let previous = previousRows[key] {
            item = previous
            if item.text != show.headline {
                item.setText(show.headline)
            }
            if item.detailText != detail {
                item.setDetailText(detail)
            }
        } else {
            item = CPListItem(text: show.headline, detailText: detail)
        }
        showRows[key] = item
        setArtwork(for: show, on: item)
        if let directions = show.venue.address.flatMap(URL.directions) {
            item.handler = { [weak self] _, completion in
                guard let self else { return completion() }
                open(directions, failure: .directionsUnavailable, completion: completion)
            }
        } else {
            item.handler = nil
        }
        return item
    }

    /// Gives a row its main artist's picture if it has loaded, or the placeholder while it loads or when there's
    /// none. A row that already has the right image is left alone, so CarPlay doesn't reload it.
    private func setArtwork(for show: ShowList_show, on item: CPListItem) {
        let url = show.headlinerArtwork(maximumWidth: artworkWidth)?.url
        let picture = url.flatMap { artwork?[$0] }
        let image = picture ?? artworkPlaceholder
        if item.image !== image {
            item.setImage(image)
        }
        if let url, picture == nil {
            rowsAwaitingArtwork[url, default: []].append(item)
        }
    }

    /// Fetches the pictures the rows are waiting for. Each goes to the rows waiting for it when it arrives; one that
    /// fails is fetched again the next time the list changes.
    private func fetchArtwork() {
        guard let artwork else { return }
        let connection = connection
        for url in rowsAwaitingArtwork.keys {
            Task { [weak self] in
                guard let image = await artwork.image(for: url), let self, connection == self.connection else { return }
                for item in rowsAwaitingArtwork.removeValue(forKey: url) ?? [] {
                    item.setImage(image)
                }
                resendShowsWhenArtworkSettles()
            }
        }
    }

    /// Gives the list its rows again once pictures stop arriving. When pictures arrive while CarPlay is still setting
    /// the list up, it can miss `setImage(_:)` on rows it hasn't drawn yet, which keep the placeholder until the list
    /// is given its rows again.
    private func resendShowsWhenArtworkSettles() {
        artworkResend?.cancel()
        let connection = connection
        artworkResend = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(500))
            guard let self, !Task.isCancelled, connection == self.connection else { return }
            shows.updateSections(shows.sections)
        }
    }

    /// Opens Maps on the car's screen, as CarPlay shows apps that the scene opens there.
    private func open(_ directions: URL, failure: LocalizedStringResource, completion: @escaping () -> Void) {
        guard let scene else { return completion() }
        Task {
            defer { completion() }
            if await !scene.open(directions, options: nil) {
                showAlert(String(inAppLanguage: failure))
            }
        }
    }

    // MARK: - Episodes

    private func updateEpisodes() {
        _ = settings.locale
        let title = String(inAppLanguage: .podcastEpisodes)
        let replacedTemplate = episodes.title != title
        if replacedTemplate {
            episodes = Self.makeEpisodesTemplate()
        } else {
            episodes.tabTitle = String(inAppLanguage: .podcast)
        }
        var items: [CPListItem] = podcastFeed.items.map(makeItem)
        if let footer = footer(for: podcastFeed) {
            items.append(footer)
        }
        episodes.updateSections(items.isEmpty ? [] : [CPListSection(items: items)])
        episodes.emptyViewTitleVariants = [String(inAppLanguage: podcastFeed.hasLoaded ? .noPodcastEpisodes : .loading)]
        if replacedTemplate {
            tabs?.updateTemplates([shows, episodes, places])
        }
    }

    private func makeItem(for episode: PodcastsQuery.Data.Podcasts.Edge.Node) -> CPListItem {
        let date = episode.date.map { Date(apiTimestamp: $0).formatted(.postedDate) }
        let item = CPListItem(text: episode.title, detailText: date)
        item.isPlaying = player.isPlaying(id: episode.id)
        item.playingIndicatorLocation = .trailing
        item.handler = { [weak self] _, completion in
            guard let self else { return completion() }
            play(id: episode.id, completion: completion)
        }
        return item
    }

    // MARK: - Places

    /// The neighborhoods and the cuisines, those with the most places first, each of which opens the list of its places.
    /// They end with a row for every place, so that those the car has no room for can still be found.
    private func updatePlaces() {
        _ = settings.locale
        let title = String(inAppLanguage: .places)
        let replacedTemplate = places.title != title
        if replacedTemplate {
            places = Self.makePlacesTemplate()
        }
        let all = placeFeed.items
        var rest: [CPListItem] = []
        if !all.isEmpty {
            rest.append(browseRow(String(inAppLanguage: .viewAllPlaces(all.count)), title: title, filter: nil))
        }
        if let footer = footer(for: placeFeed) {
            rest.append(footer)
        }
        let terms = all.carTerms(limit: CPListTemplate.maximumItemCount - rest.count, locale: AppLanguage.locale)
        let browsing: [(kind: PlaceTermKind, heading: LocalizedStringResource, terms: [PlaceTermCount])] = [
            (.neighborhood, .neighborhoods, terms.neighborhoods), (.cuisine, .cuisines, terms.cuisines),
        ]
        let termSections: [(header: String?, items: [CPListItem])] = browsing.map { kind, heading, terms in
            let rows = terms.map { item in
                browseRow(
                    item.term.name, detail: String(inAppLanguage: .placeCount(item.count)), emoji: item.term.emoji, title: item.term.name,
                    filter: (kind, item.term.slug))
            }
            return (header: String(inAppLanguage: heading), items: rows)
        }
        let sections = carSections(termSections, trailing: rest, maxSections: CPListTemplate.maximumSectionCount).map {
            CPListSection(items: $0.items, header: $0.header, sectionIndexTitle: nil)
        }
        places.updateSections(sections)
        places.emptyViewTitleVariants = [String(inAppLanguage: placeFeed.hasLoaded ? .noPlaces : .loading)]
        if replacedTemplate {
            tabs?.updateTemplates([shows, episodes, places])
        }
        refreshOpenedPlaces()
    }

    /// A row that opens a list of places, narrowed by `filter` or all of them when nil.
    private func browseRow(
        _ text: String, detail: String? = nil, emoji: String? = nil, title: String, filter: (kind: PlaceTermKind, slug: String)?
    ) -> CPListItem {
        let item = CPListItem(text: text, detailText: detail, image: emoji.flatMap(picture(of:)))
        item.accessoryType = .disclosureIndicator
        item.handler = { [weak self] _, completion in
            guard let self else { return completion() }
            openList(title: title, filter: filter, completion: completion)
        }
        return item
    }

    /// Opens one list over the tabs, however fast the rows are tapped. CarPlay allows an audio app only so many
    /// templates over one another, and throws an exception at the next.
    private func openList(title: String, filter: (kind: PlaceTermKind, slug: String)?, completion: @escaping () -> Void) {
        guard !isOpeningPlaces, let tabs, interfaceController?.topTemplate === tabs else { return completion() }
        let list = CPListTemplate(title: title, sections: [])
        openedPlaces = OpenedCarPlaces(template: list, filter: filter, start: 0)
        presentPlaces(list, replacing: nil, completion: completion)
    }

    /// A CPListTemplate's navigation title is read-only. Replace only the visible list, keeping the page and filter.
    private func presentPlaces(_ list: CPListTemplate, replacing previous: CPListTemplate?, completion: @escaping () -> Void) {
        guard let interfaceController, let tabs else { return completion() }
        isOpeningPlaces = true
        let currentConnection = connection
        Task {
            var presented = false
            defer {
                if currentConnection == connection {
                    isOpeningPlaces = false
                    // A language change may have arrived while the car was presenting the list.
                    if presented { updatePlacesTitle() }
                }
                completion()
            }
            do {
                guard currentConnection == connection else { return }
                if let previous {
                    guard interfaceController.topTemplate === previous,
                        try await interfaceController.popTemplate(animated: false)
                    else { return }
                }
                guard currentConnection == connection, interfaceController.topTemplate === tabs else { return }
                openedPlaces?.template = list
                refreshOpenedPlaces()
                presented = try await interfaceController.pushTemplate(list, animated: previous == nil)
            } catch {
                if currentConnection == connection, openedPlaces?.template === list {
                    openedPlaces = nil
                }
                Logger.carPlay.error("Couldn't show the places: \(error.localizedDescription, privacy: .public)")
            }
        }
    }

    private func updatePlacesTitle() {
        guard !isOpeningPlaces, let opened = openedPlaces, let previous = opened.template,
            interfaceController?.topTemplate === previous,
            let replacement = opened.replacement(for: String(inAppLanguage: .places))
        else { return }
        presentPlaces(replacement, replacing: previous) {}
    }

    /// Rebuilds the currently open place list from the latest feed, language, and car list limits.
    private func refreshOpenedPlaces() {
        guard let opened = openedPlaces, let list = opened.template else {
            openedPlaces = nil
            return
        }
        guard isOpeningPlaces || interfaceController?.templates.contains(where: { $0 === list }) == true else {
            openedPlaces = nil
            return
        }
        let all = placeFeed.items
        let items: [PlaceSummary]
        let shared: PlaceTermKind?
        if let filter = opened.filter {
            items = all.matching(PlaceFilters().with(filter.kind, filter.slug))
            shared = filter.kind
        } else {
            items = all
            shared = nil
        }
        let start = opened.start < items.count ? opened.start : 0
        openedPlaces?.start = start
        show(items, from: start, sharing: shared, in: list)
        updatePlacesTitle()
    }

    /// Fills `list` with the places from `start` on. When there are more than the car shows, the last row replaces them
    /// with the ones after.
    private func show(_ places: [PlaceSummary], from start: Int, sharing shared: PlaceTermKind?, in list: CPListTemplate) {
        let page = places.carPage(from: start, limit: CPListTemplate.maximumItemCount)
        var items = page.places.map { place in
            let item = CPListItem(text: place.title, detailText: place.about(leavingOut: shared), image: picture(of: place.emoji))
            if let directions = place.directionsURL {
                item.handler = { [weak self] _, completion in
                    guard let self else { return completion() }
                    open(directions, failure: .placeDirectionsUnavailable, completion: completion)
                }
            }
            return item
        }
        if let next = page.next {
            let more = CPListItem(text: String(inAppLanguage: .loadMore), detailText: nil)
            more.handler = { [weak self, weak list] _, completion in
                if let self, let list, openedPlaces?.template === list {
                    openedPlaces?.start = next
                    // Emptied first, without a message, or CarPlay leaves the list scrolled to its end.
                    list.emptyViewTitleVariants = []
                    list.updateSections([])
                    refreshOpenedPlaces()
                }
                completion()
            }
            items.append(more)
        }
        list.updateSections(items.isEmpty ? [] : [CPListSection(items: items)])
        list.emptyViewTitleVariants = [String(inAppLanguage: .noPlaces)]
    }

    /// What a place or a cuisine has for a picture, drawn once for the car's screen.
    private func picture(of emoji: String) -> UIImage? {
        if let picture = placePictures[emoji] { return picture }
        guard let traits = interfaceController?.carTraitCollection else { return nil }
        let picture = CarPlayArtwork.emoji(emoji, size: CPListItem.maximumImageSize, traits: traits)
        placePictures[emoji] = picture
        return picture
    }

    // MARK: - Pagination

    /// A connection is never cut short: a list ends with Load More while there's more, or Try Again after a failure.
    private func footer<Filter, Item>(for feed: CursorFeed<Filter, Item>) -> CPListItem? {
        if let error = feed.error {
            // Retrying clears the error, so this row is replaced by Load More, or by nothing, while it runs.
            let item = CPListItem(
                text: String(inAppLanguage: .tryAgain),
                detailText: error.readerMessage ?? String(inAppLanguage: .couldNotLoad),
                image: UIImage(systemName: "exclamationmark.triangle")
            )
            item.handler = { _, completion in
                Task {
                    await feed.retry()
                    completion()
                }
            }
            return item
        }
        guard feed.hasNextPage else { return nil }
        let item = CPListItem(text: String(inAppLanguage: feed.isLoading ? .loading : .loadMore), detailText: nil)
        item.isEnabled = !feed.isLoading
        item.handler = { _, completion in
            Task {
                await feed.loadMore()
                completion()
            }
        }
        return item
    }

    // MARK: - Playback

    /// Plays the chosen episode. Choosing another before this one loads cancels it, so a slow response can't
    /// replace the episode chosen last.
    private func play(id: String, completion: @escaping () -> Void) {
        playback?.cancel()
        playback = Task {
            defer { completion() }
            do {
                guard let podcast = try await client.data(for: PodcastQuery(id: id)).podcast else {
                    showAlert(String(inAppLanguage: .notFound))
                    return
                }
                guard let episode = PodcastPlayer.Episode(podcast) else {
                    showAlert(String(inAppLanguage: .audioUnavailable))
                    return
                }
                player.play(episode)
                showNowPlaying()
            } catch {
                guard !Task.isCancelled, !(error is CancellationError) else { return }
                Logger.carPlay.error("Couldn't load episode: \(error.localizedDescription, privacy: .public)")
                showAlert(error.readerMessage ?? String(inAppLanguage: .couldNotLoad))
            }
        }
    }

    /// Playback fails after Now Playing is showing, when the audio session or the episode's audio fails to load.
    private func alertPlaybackFailure() {
        let failed = player.error != nil
        if failed, !playbackFailed {
            showAlert(String(inAppLanguage: .playbackUnavailable))
        }
        playbackFailed = failed
    }

    private func showNowPlaying() {
        guard let interfaceController, interfaceController.topTemplate !== CPNowPlayingTemplate.shared else { return }
        // A driver who opened a list of places while the episode loaded stays in it. The episode still plays.
        if isOpeningPlaces { return }
        if let placeList = openedPlaces?.template, interfaceController.topTemplate === placeList { return }
        interfaceController.pushTemplate(CPNowPlayingTemplate.shared, animated: true, completion: nil)
    }

    private func showAlert(_ message: String) {
        guard let interfaceController else { return }
        let dismiss = CPAlertAction(title: String(inAppLanguage: .done), style: .cancel) { [weak self] _ in
            self?.interfaceController?.dismissTemplate(animated: true, completion: nil)
        }
        // CarPlay presents one template at a time.
        if interfaceController.presentedTemplate != nil {
            interfaceController.dismissTemplate(animated: false, completion: nil)
        }
        interfaceController.presentTemplate(
            CPAlertTemplate(titleVariants: [message], actions: [dismiss]),
            animated: true,
            completion: nil
        )
    }
}

/// Which of a show's rows: one under its day, or one with the date in it, for a list with too many days for sections.
private nonisolated struct ShowRowKey: Hashable {
    let id: String
    let dated: Bool
}

/// The place list currently pushed over the tabs, and what fills it.
struct OpenedCarPlaces {
    weak var template: CPListTemplate?
    let filter: (kind: PlaceTermKind, slug: String)?
    var start: Int

    func replacement(for placesTitle: String) -> CPListTemplate? {
        guard filter == nil, let template, template.title != placesTitle else { return nil }
        return CPListTemplate(title: placesTitle, sections: [])
    }
}
#endif
