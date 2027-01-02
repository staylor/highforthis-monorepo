import SwiftUI

enum Route: Hashable {
    case show(id: String, title: String)
    /// An artist's or a venue's shows, which their page links to, with the artist's or the venue's name.
    case shows(ShowFilter, name: String?)
    case artist(slug: String, name: String)
    case venue(slug: String, name: String)
    case podcast(id: String, title: String)
    case post(slug: String, title: String)
    #if os(watchOS)
    case podcasts, posts, nowPlaying
    #else
    case search(text: String = "")
    /// All of one kind of thing a search found.
    case searchResults(SearchFilter)
    /// A list of the places, which the reader can narrow further.
    case places(PlaceKind, PlaceFilters)
    #endif
    #if os(tvOS)
    /// A place on a screen of its own, with what a search found of it. Elsewhere it opens in a sheet.
    case place(id: String, found: PlaceSummary? = nil)
    #endif
    /// The stats, which open on the artists or on the venues.
    case stats(StatsSubject)
}

/// A route as a link pushes it: with how deep in the stack the screen it opens is. A list draws a link as selected
/// while its value is anywhere in the stack, so without the depth, a show's row on its artist's or its venue's page
/// stayed highlighted on the way there from that show: gray on a phone, and on iPad solid pink behind pink text.
private struct PushedRoute: Hashable {
    let route: Route
    let depth: Int
    /// The incoming link that opened it, so the same link opened again opens a new screen, and undoes what was chosen
    /// on the one it opened before.
    var deepLinkID: UUID?
}

extension EnvironmentValues {
    /// How deep in its stack a screen is. A tab's first screen is at 0.
    @Entry fileprivate var navigationDepth = 0
}

/// A link that pushes a route onto its tab's stack.
struct RouteLink<Label: View>: View {
    @Environment(\.navigationDepth) private var depth
    private let route: Route
    private let label: Label

    init(_ route: Route, @ViewBuilder label: () -> Label) {
        self.route = route
        self.label = label()
    }

    var body: some View {
        NavigationLink(value: PushedRoute(route: route, depth: depth + 1)) { label }
            .spacedListRow()
    }
}

extension RouteLink where Label == Text {
    init(_ title: LocalizedStringResource, route: Route) {
        self.init(route) { Text(title) }
    }
}

/// A request to reset a tab's stack to `routes` from an incoming Universal Link, and to show what the link asks for on
/// the screen it opens. Each link is a request of its own, so the same one opened again undoes what was chosen since.
struct DeepLinkStackRequest: Equatable {
    let id = UUID()
    let routes: [Route]
    /// The year the tab's first screen is to show, or nil for what it shows until a year is chosen.
    var year: Int?
    var statsSubject: StatsSubject?
    #if !os(watchOS)
    var placeKind: PlaceKind?
    #endif
    /// A tab moved by a resize opens over what Shows was displaying.
    var overShows = false
}

/// What the reader has open in a tab: what they chose on its first screen, and the screens over that. The History and
/// Stats tabs keep one up to date, so that it can move to Shows when a narrower window has no room for them.
final class OpenScreens {
    var year: Int?
    var statsSubject = StatsSubject.artists
    var searchText = ""
    fileprivate(set) var routes: [Route] = []
}

/// The screens over a stack's first one.
@Observable private final class StackPath {
    var path: [PushedRoute]
    /// How many pushes the stack has turned away. Its path doesn't change when it turns one away, so this is what
    /// redraws it then.
    private(set) var refusedPushes = 0

    init(_ path: [PushedRoute] = []) {
        self.path = path
    }

    /// The path, which takes each route only at the depth its link pushed it for. A Mac's list opens the row it has
    /// selected, and when a Mac's rows were in lists, the first time a screen three deep was popped, the tab's first list
    /// pushed its row again, on top of the rest: Back from an artist's shows landed on the show that led to the artist.
    var accepted: [PushedRoute] {
        get { path }
        set {
            let kept = Array(newValue.enumerated().prefix { $0.offset + 1 == $0.element.depth }.map(\.element))
            if kept.count < newValue.count {
                refusedPushes += 1
            }
            path = kept
        }
    }
}

struct BrowseStack<Root: View>: View {
    private let root: Root
    private let showPlayer: (() -> Void)?
    private let deepLink: DeepLinkStackRequest?
    private let openScreens: OpenScreens?
    @State private var stack = StackPath()
    @State private var handledLinkID: UUID?

    init(
        showPlayer: (() -> Void)? = nil,
        deepLink: DeepLinkStackRequest? = nil,
        openScreens: OpenScreens? = nil,
        @ViewBuilder root: () -> Root
    ) {
        self.root = root()
        self.showPlayer = showPlayer
        self.deepLink = deepLink
        self.openScreens = openScreens
        #if DEBUG && os(watchOS)
        // XCUI launches a watch app by bundle ID. Seed the stack once with the link WidgetKit would deliver.
        if UITestFixtures.isEnabled, let value = ProcessInfo.processInfo.environment["UI_TEST_WIDGET_URL"],
            let url = URL(string: value), let link = WatchShowLink(url: url)
        {
            _stack = State(initialValue: StackPath(Self.routes(for: link)))
        }
        #endif
    }

    var body: some View {
        // Read here so that turning a push away redraws the stack, which drops the screen it showed for that push.
        let _ = stack.refusedPushes
        NavigationStack(path: stackPath) {
            root
                .modifier(PlayerInset(showPlayer: showPlayer))
                .tabToolbar()
                .trailingToolbar()
                .pageGround()
                .navigationDestination(for: PushedRoute.self) { pushed in
                    destination(pushed.route)
                        .modifier(PlayerInset(showPlayer: showPlayer))
                        .trailingToolbar()
                        .pageGround()
                        .environment(\.navigationDepth, pushed.depth)
                        // A link can put another route of the same kind where one is, such as the venues' stats in place
                        // of the artists'. Without an identity of its own, the new screen would keep the old one's state.
                        .id(pushed)
                }
        }
        // A Mac needs the tab to appear before setting its path. Returning to the tab runs this action again,
        // so only a new link request should replace the reader's path.
        .onChange(of: deepLink?.id, initial: true) {
            guard let deepLink, deepLink.id != handledLinkID else { return }
            handledLinkID = deepLink.id
            // A second resize replaces the previously moved History and its details. Keep
            // the identities of the original Shows screens so Back restores their state.
            var next: [PushedRoute] = []
            if deepLink.overShows {
                for pushed in stack.path {
                    if case .shows(let filter, _) = pushed.route, filter.isByYear { break }
                    next.append(pushed)
                }
            }
            for route in deepLink.routes {
                next.append(PushedRoute(route: route, depth: next.count + 1, deepLinkID: deepLink.id))
            }
            #if os(macOS)
            // Changing tabs empties the path of the tab it opens, just after this.
            Task {
                if handledLinkID == deepLink.id { stack.path = next }
            }
            #else
            stack.path = next
            #endif
        }
        .onChange(of: stack.path, initial: true) { openScreens?.routes = stack.path.map(\.route) }
        #if os(watchOS)
        .onOpenURL { url in
            if let link = WatchShowLink(url: url) { stack.path = Self.routes(for: link) }
        }
        #endif
    }

    #if os(watchOS)
    private static func routes(for link: WatchShowLink) -> [PushedRoute] {
        var routes = [PushedRoute(route: .shows(ShowFilter(kind: .upcoming), name: nil), depth: 1)]
        if let id = link.id {
            routes.append(PushedRoute(route: .show(id: id, title: link.title ?? String(localized: .shows)), depth: 2))
        }
        return routes
    }
    #endif

    /// The stack's path, as `StackPath` takes it.
    private var stackPath: Binding<[PushedRoute]> {
        #if os(macOS)
        // A Mac's tabs share one column, which follows the stack that was last given a binding. Closures make a new one on
        // each redraw, so after one of every tab, the column followed a hidden tab's stack, and closed the screens of the
        // one in view. This is the same binding each time. Its rows are buttons and not in a list, so none is pushed twice.
        $stack.accepted
        #else
        // With a key path's binding, SwiftUI takes a push that was turned away for no change, and leaves its screen up.
        Binding {
            stack.accepted
        } set: {
            stack.accepted = $0
        }
        #endif
    }

    @ViewBuilder private func destination(_ route: Route) -> some View {
        switch route {
        case .show(let id, let title):
            ShowDetail(id: id, title: title)
        case .shows(let filter, let name):
            ShowList(kind: filter.kind, artist: filter.artist, venue: filter.venue, year: filter.year, name: name)
        case .artist(let slug, let name):
            ArtistDetail(slug: slug, name: name)
        case .venue(let slug, let name):
            VenueDetail(slug: slug, name: name)
        case .podcast(let id, let title):
            PodcastDetail(id: id, title: title)
        case .post(let slug, let title):
            PostDetail(slug: slug, title: title)
        #if os(watchOS)
        case .podcasts: PodcastList()
        case .posts: PostList()
        case .nowPlaying: NowPlayingView()
        #else
        case .search(let text):
            SearchScreen(text: text, openScreens: openScreens)
        case .searchResults(let filter):
            SearchResultList(filter: filter)
        case .places(let kind, let filters):
            PlaceList(kind: kind, filters: filters)
        #endif
        #if os(tvOS)
        case .place(let id, let found):
            PlaceDetail(id: id, found: found)
        #endif
        case .stats(let subject):
            #if os(watchOS)
            // Every link to the watch's stats opens them on the artists.
            ShowStats()
            #else
            ShowStats(subject: subject)
            #endif
        }
    }
}

extension View {
    /// A screen's title in the app's language. Given the string resource, the bar of an iPad or an unfolded iPhone
    /// keeps the title in the language it first drew it in, so this gives it the words, which another language
    /// changes.
    func navigationTitle(inAppLanguage title: LocalizedStringResource) -> some View {
        navigationTitle(String(inAppLanguage: title))
    }

    /// What every tab's first screen has in its bar: the settings menu, and on iPhone and iPad a button for the search,
    /// which has a tab elsewhere. Apple TV has a Settings tab instead, and the watch follows its phone.
    @ViewBuilder fileprivate func tabToolbar() -> some View {
        #if os(iOS)
        // Opposite the screen's own buttons, which a phone's bar has little room beside.
        toolbar {
            ToolbarItemGroup(placement: .topBarLeading) {
                SettingsMenu()
                RouteLink(.search()) { Label(.search, systemImage: "magnifyingglass") }
                    .accessibilityIdentifier("open-search")
            }
        }
        #elseif os(macOS)
        toolbar {
            ToolbarItem { SettingsMenu() }
        }
        #else
        self
        #endif
    }
}

extension View {
    /// Keeps the buttons of a Mac's toolbar at its far end. They'd otherwise move to the near one whenever the toolbar has
    /// no title, which is while the screen's own is in view (`detailTitle`).
    @ViewBuilder fileprivate func trailingToolbar() -> some View {
        #if os(macOS)
        toolbar { ToolbarSpacer(.flexible) }
        #else
        self
        #endif
    }
}

private struct PlayerInset: ViewModifier {
    @Environment(PodcastPlayer.self) private var player
    let showPlayer: (() -> Void)?

    func body(content: Content) -> some View {
        // On 26.0 the bar must belong to the scrolling content, not TabView or NavigationStack.
        #if os(watchOS)
        content
        #else
        content.safeAreaBar(edge: .bottom, spacing: 0) {
            if let showPlayer, player.episode != nil {
                PlayerAccessory(openPlayer: showPlayer)
                    .glassEffect(.regular, in: .rect(cornerRadius: 16))
                    #if os(macOS)
                .frame(maxWidth: 560)
                    #endif
                    .padding()
            }
        }
        #endif
    }
}

extension EnvironmentValues {
    /// Whether the history and the stats are tabs of their own, as `ContentView` decides. Where they aren't, Shows links
    /// to the history, and the history to the stats.
    @Entry var historyHasATab = true
}

extension StatsEntity {
    var route: Route {
        switch kind {
        case .artist: .artist(slug: slug, name: name)
        case .venue: .venue(slug: slug, name: name)
        }
    }
}
