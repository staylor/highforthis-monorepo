import SwiftUI

struct ContentView: View {
    @Environment(PodcastPlayer.self) private var player
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var selection = AppTab.shows
    @State private var showingPlayer = false
    @State private var deepLinks: [AppTab: DeepLinkStackRequest] = [:]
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
        // A Mac opens each link in a new window, unless one that's open takes it.
        .handlesExternalEvents(preferring: ["*"], allowing: ["*"])
            #endif
            #if DEBUG
        // XCUIApplication.open can relaunch the app. Deliver the next link to the window already on screen.
        .overlay {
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
            .frame(minWidth: 560, minHeight: 440)
        #else
        tabs(showPlayer: openPlayer)
        #endif
    }

    private var openPlayer: () -> Void {
        { showingPlayer = true }
    }

    /// The tabs, each with its own stack. `showPlayer` puts the player at the bottom of each screen, and opens Now
    /// Playing from it.
    private func tabs(showPlayer: (() -> Void)? = nil) -> some View {
        TabView(selection: $selection) {
            Tab(.shows, systemImage: "calendar", value: .shows) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.shows]) { ShowList(kind: .upcoming) }
            }
            Tab(.podcast, systemImage: "mic.circle", value: .podcast) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.podcast]) { PodcastList() }
            }
            #if !os(tvOS)
            // tvOS can't open YouTube.
            Tab(.videos, systemImage: "video", value: .videos) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.videos]) { VideoList(deepLink: deepLinks[.videos]) }
            }
            #endif
            Tab(.posts, systemImage: "note.text", value: .posts) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.posts]) { PostList() }
            }
            Tab(.showHistory, systemImage: "clock.arrow.circlepath", value: .history) {
                BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.history]) {
                    ShowList(kind: .history, deepLink: deepLinks[.history])
                }
            }
            if statsHaveATab {
                Tab(.stats, systemImage: "chart.bar.xaxis", value: .stats) {
                    BrowseStack(showPlayer: showPlayer, deepLink: deepLinks[.stats]) {
                        ShowStats(subject: deepLinks[.stats]?.statsSubject ?? .artists, deepLink: deepLinks[.stats])
                    }
                }
            }
            #if os(tvOS)
            // A gear without its name, as the system's own apps have a magnifying glass for Search: with a sixth
            // name the bar is too wide for its tabs in Spanish and in French, and scrolls them.
            Tab(value: .settings) {
                SettingsList()
            } label: {
                Image(systemName: "gearshape").accessibilityLabel(.settings)
            }
            // While an episode is loaded, the player is a tab of its own. It comes last, because adding a tab
            // before the others resets their navigation.
            if player.episode != nil {
                Tab(.nowPlaying, systemImage: "waveform", value: .nowPlaying) {
                    NowPlayingView()
                }
            }
            #endif
        }
        #if !os(tvOS)
        .tabViewStyle(.sidebarAdaptable)
        #endif
        .environment(\.statsHaveATab, statsHaveATab)
        // A window narrowed past room for the Stats tab gives its place to History, which links to the stats.
        .onChange(of: statsHaveATab) { _, hasTab in
            if !hasTab, selection == .stats { selection = .history }
        }
    }

    /// Whether Stats is a tab of its own. A tab bar along the bottom of the screen holds five tabs before it puts the
    /// rest behind More, as an iPhone's always does and an iPad's does in a narrow window, so there the History tab
    /// links to the stats instead.
    private var statsHaveATab: Bool {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .pad && horizontalSizeClass == .regular
        #else
        true
        #endif
    }

    private func open(_ url: URL) {
        guard let link = WebDeepLink(url: url) else { return }
        showingPlayer = false
        let destination: (tab: AppTab, routes: [Route])
        var year: Int?
        var statsSubject: StatsSubject?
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
            destination = (.history, [])
            year = linkedYear
        case .stats(let subject):
            destination = statsHaveATab ? (.stats, []) : (.history, [.stats(subject)])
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
        }
        selection = destination.tab
        deepLinks[destination.tab] = DeepLinkStackRequest(routes: destination.routes, year: year, statsSubject: statsSubject)
    }
}

private enum AppTab: Hashable {
    case nowPlaying, shows, podcast, videos, posts, history, stats, settings
}

#Preview {
    ContentView().environment(PodcastPlayer()).environment(AppSettings(defaults: nil))
}
