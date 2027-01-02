import SwiftUI

struct ContentView: View {
    @Environment(PodcastPlayer.self) private var player
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var selection = AppTab.shows
    @State private var showingPlayer = false
    @State private var deepLinks: [AppTab: DeepLinkStackRequest] = [:]
    @State private var openInHistory = OpenScreens()
    @State private var openInStats = OpenScreens()
    /// The places, which their tab and the lists it opens share.
    @State private var places = Feeds.places()
    #if !os(tvOS)
    @State private var placeSelection = PlaceSelection()
    #endif
    #if DEBUG
    @State private var appliedLaunchURL = false
    #endif

    var body: some View {
        #if os(tvOS)
        tabs()
            .onPlayPauseCommand { player.togglePlayback() }
            .onChange(of: player.episode == nil) { _, stopped in
                if stopped, selection == .nowPlaying { selection = .podcast }
            }
            .onOpenURL(perform: open)
        #else
        playbackContainer
            .sheet(isPresented: $showingPlayer) {
                NowPlayingView()
                    .presentationDetents([.medium, .large])
                    .presentationDragIndicator(.visible)
            }
            .onChange(of: player.episode?.id) { _, id in
                if id == nil { showingPlayer = false }
            }
            .onOpenURL(perform: open)
            #if os(macOS)
        // On macOS, Universal Links arrive as browsing user activities rather than through `onOpenURL`.
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL { open(url) }
        }
        // A Mac opens each link in a new window, unless one that's open takes it.
        .handlesExternalEvents(preferring: ["*"], allowing: ["*"])
            #endif
            #if DEBUG
        // XCUIApplication.open can relaunch the app. Deliver the next link to the window already on screen.
        .overlay {
            if placeSelection.opened == nil { testLink }
        }
        .task {
            if !appliedLaunchURL, UITestFixtures.isEnabled,
                let raw = ProcessInfo.processInfo.environment["UI_TEST_OPEN_URL"],
                let url = URL(string: raw)
            {
                appliedLaunchURL = true
                open(url)
            }
        }
        #endif
        #endif
    }

    #if DEBUG && !os(tvOS)
    @ViewBuilder private var testLink: some View {
        if UITestFixtures.isEnabled, let raw = ProcessInfo.processInfo.environment["UI_TEST_NEXT_URL"],
            let url = URL(string: raw)
        {
            Button {
                open(url)
            } label: {
                Image(systemName: "link")
            }
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("open-test-link")
        }
    }
    #endif

    /// The tabs, with the player in the tab bar's accessory where there's one for it, and otherwise at the bottom of
    /// each screen.
    @ViewBuilder private var playbackContainer: some View {
        #if os(iOS) && compiler(>=6.2.3)
        if #available(iOS 26.1, *) {
            tabs().tabViewBottomAccessory(isEnabled: player.episode != nil) {
                PlayerAccessory(openPlayer: openPlayer)
            }
        } else {
            tabs(showPlayer: openPlayer)
        }
        #elseif os(macOS)
        tabs(showPlayer: openPlayer)
            .frame(minWidth: 700, minHeight: 500)
        #else
        tabs(showPlayer: openPlayer)
        #endif
    }

    #if os(tvOS)
    /// The symbol, with a name of its own: a tab added while the app is open doesn't use its label's until it has focus.
    private var nowPlayingSymbol: UIImage {
        let symbol = UIImage(systemName: "waveform", withConfiguration: UIImage.SymbolConfiguration(textStyle: .body)) ?? UIImage()
        symbol.accessibilityLabel = String(inAppLanguage: .nowPlaying)
        return symbol
    }
    #endif

    private var openPlayer: () -> Void {
        { showingPlayer = true }
    }

    /// The tabs, each with its own stack. `showPlayer` puts the player at the bottom of each screen, and opens Now
    /// Playing from it.
    private func tabs(showPlayer: (() -> Void)? = nil) -> some View {
        TabView(selection: $selection) {
            Tab(value: .shows) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.shows]) { ShowList(kind: .upcoming) }
            } label: {
                TabLabel(title: .shows, systemImage: "calendar")
            }
            Tab(value: .podcast) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.podcast]) { PodcastList() }
            } label: {
                TabLabel(title: .podcast, systemImage: "mic.circle")
            }
            #if !os(tvOS)
            // tvOS can't open YouTube.
            Tab(.videos, systemImage: "video", value: .videos) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.videos]) { VideoList(deepLink: deepLinks[.videos]) }
            }
            #endif
            Tab(value: .posts) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.posts]) { PostList() }
            } label: {
                TabLabel(title: .posts, systemImage: "note.text")
            }
            Tab(value: .places) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.places]) { PlacesScreen(deepLink: deepLinks[.places]) }
            } label: {
                TabLabel(title: .places, systemImage: "mappin.and.ellipse")
            }
            if historyHasATab {
                Tab(value: .history) {
                    BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.history], openScreens: openInHistory) {
                        ShowList(kind: .history, deepLink: deepLinks[.history], openScreens: openInHistory)
                    }
                } label: {
                    TabLabel(title: .showHistory, systemImage: "clock.arrow.circlepath")
                }
                Tab(value: .stats) {
                    BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.stats], openScreens: openInStats) {
                        ShowStats(
                            subject: deepLinks[.stats]?.statsSubject ?? .artists, deepLink: deepLinks[.stats], openScreens: openInStats)
                    }
                } label: {
                    #if os(tvOS)
                    Image(systemName: "chart.bar.xaxis").accessibilityLabel(.stats)
                    #else
                    TabLabel(title: .stats, systemImage: "chart.bar.xaxis")
                    #endif
                }
            }
            #if !os(iOS)
            // An iPhone's tab bar is full, and an upright iPad's scrolls its tabs already, so there every tab's first
            // screen has a button for the search instead.
            Tab(value: .search, role: .search) {
                BrowseStack(showPlayer: showPlayer) { SearchScreen() }
            } label: {
                #if os(tvOS)
                Image(systemName: "magnifyingglass").accessibilityLabel(.search)
                #else
                Label(.search, systemImage: "magnifyingglass")
                #endif
            }
            #endif
            #if os(tvOS)
            Tab(value: .settings) {
                SettingsList()
            } label: {
                Image(systemName: "gearshape").accessibilityLabel(.settings)
            }
            // While an episode is loaded, the player is a tab of its own. It comes last, because adding a tab
            // before the others resets their navigation.
            if player.episode != nil {
                Tab(value: .nowPlaying) {
                    NowPlayingView()
                } label: {
                    Image(uiImage: nowPlayingSymbol).accessibilityLabel(.nowPlaying)
                }
            }
            #endif
        }
        #if !os(tvOS)
        .tabViewStyle(.sidebarAdaptable)
            #if os(macOS)
        .tabViewSidebarHeader { SidebarLogo() }
            #endif
        .environment(placeSelection)
        .sheet(item: $placeSelection.opened) { opened in
            PlaceSheet(opened)
                #if DEBUG
            .overlay { testLink }
                #endif
        }
        #endif
        .environment(places)
        .environment(\.historyHasATab, historyHasATab)
        // A window narrowed past room for the History and Stats tabs opens the one it was showing over Shows, as the reader
        // left it.
        .onChange(of: historyHasATab) { _, hasTab in
            guard !hasTab, selection == .history || selection == .stats else { return }
            var routes = [Self.history(year: openInHistory.year)]
            if selection == .stats { routes.append(.stats(openInStats.statsSubject)) }
            let moved = selection == .stats ? openInStats : openInHistory
            routes += moved.routes.map { $0 == .search() ? .search(text: moved.searchText) : $0 }
            deepLinks[.shows] = DeepLinkStackRequest(routes: routes, overShows: true)
            selection = .shows
        }
    }

    /// Whether History and Stats are tabs of their own. A tab bar along the bottom of the screen holds five tabs before
    /// it puts the rest behind More, as an iPhone's always does and an iPad's does in a narrow window, so there the Shows
    /// tab links to the history instead, and the history to the stats.
    private var historyHasATab: Bool {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .pad && horizontalSizeClass == .regular
        #else
        true
        #endif
    }

    /// The history as a screen over another.
    private static func history(year: Int? = nil) -> Route {
        .shows(ShowFilter(kind: .history, year: year), name: nil)
    }

    private func open(_ url: URL) {
        guard let link = WebDeepLink(url: url) else { return }
        showingPlayer = false
        #if !os(tvOS)
        placeSelection.opened = nil
        #endif
        let destination: (tab: AppTab, routes: [Route])
        var year: Int?
        var statsSubject: StatsSubject?
        var placeKind: PlaceKind?
        switch link {
        case .shows:
            destination = (.shows, [])
        case .show(let id):
            destination = (.shows, [.show(id: id, title: "")])
        case .artist(let slug):
            destination = (.shows, [.artist(slug: slug, name: "")])
        case .venue(let slug):
            destination = (.shows, [.venue(slug: slug, name: "")])
        case .history(let linkedYear):
            destination = historyHasATab ? (.history, []) : (.shows, [Self.history(year: linkedYear)])
            year = linkedYear
        case .stats(let subject):
            destination = historyHasATab ? (.stats, []) : (.shows, [Self.history(), .stats(subject)])
            statsSubject = subject
        case .posts:
            destination = (.posts, [])
        case .post(let slug):
            destination = (.posts, [.post(slug: slug, title: "")])
        case .podcast:
            destination = (.podcast, [])
        case .podcastEpisode(let id):
            destination = (.podcast, [.podcast(id: id, title: "")])
        case .videos(let linkedYear):
            #if os(tvOS)
            return
            #else
            destination = (.videos, [])
            year = linkedYear
            #endif
        case .places(let kind, let filters, let listed):
            destination = (.places, listed ? [.places(kind, filters)] : [])
            placeKind = kind
        }
        selection = destination.tab
        deepLinks[destination.tab] = DeepLinkStackRequest(
            routes: destination.routes, year: year, statsSubject: statsSubject, placeKind: placeKind)
    }
}

/// A tab's symbol and name. On Apple TV it's the name alone, and Stats, Search, Settings and Now Playing are the symbol
/// alone, as the system's own apps have Search and Settings: with more, the bar is too wide for its tabs, and scrolls them.
private struct TabLabel: View {
    let title: LocalizedStringResource
    let systemImage: String

    var body: some View {
        #if os(tvOS)
        Text(title)
        #else
        Label(title, systemImage: systemImage)
        #endif
    }
}

#if os(macOS)
/// The app's name over its tabs, as the website's logo is set.
private struct SidebarLogo: View {
    var body: some View {
        Text(.appName)
            .font(.custom(TitleType.name, size: 18))
            // In two lines where the sidebar is no wider than its tabs need: in one, the letters' outlines would be too thin.
            .lineLimit(2)
            .minimumScaleFactor(0.5)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 4)
            .padding(.bottom, 8)
            // The window says it already.
            .accessibilityHidden(true)
    }
}
#endif

private enum AppTab: Hashable {
    case nowPlaying, shows, podcast, videos, posts, places, history, stats, search, settings
}

#Preview {
    ContentView().environment(PodcastPlayer()).environment(AppSettings(defaults: nil))
}
