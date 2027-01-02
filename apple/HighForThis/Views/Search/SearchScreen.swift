import ApolloAPI
import HighForThisAPI
import SwiftUI

/// Search: a box, and as the reader types, the first few of each kind of thing that matches, as the website's search
/// page has them.
struct SearchScreen: View {
    private let openScreens: OpenScreens?
    @State private var typed: String
    @State private var search = LiveSearch()
    @Environment(Freshness.self) private var freshness: Freshness?

    init(text: String = "", openScreens: OpenScreens? = nil) {
        self.openScreens = openScreens
        _typed = State(initialValue: text)
    }

    var body: some View {
        List {
            if let matches = search.matches, !matches.groups.isEmpty {
                if matches.isFuzzy {
                    Text(.searchClosest(search.text))
                        .font(.subheadline)
                        .foregroundStyle(.secondaryText)
                        .listRowSeparatorHidden()
                        .accessibilityIdentifier("search-closest")
                }
                ForEach(matches.groups) { group in
                    SearchSection(group: group, text: search.text)
                }
            }
        }
        .listStyle(.plain)
        .overlay { message }
        .retryBar(search.matches == nil ? nil : search.error, isLoading: search.isLoading) { await search.reload(typed) }
        #if !os(tvOS)
        // tvOS draws the bar's title over what scrolls under it, and its search box says Search already.
        .navigationTitle(inAppLanguage: .search)
        #endif
        .modifier(SearchBox(text: $typed))
        .onChange(of: typed, initial: true) { openScreens?.searchText = typed }
        // Each letter starts this again, which cancels the search for the letters before it.
        .task(id: typed) { await search.type(typed) }
        .refreshable(isLoading: search.isLoading) { await search.reload(typed) }
        // Back after a while away, what it found may be out of date
        .onChange(of: freshness?.generation) {
            Task { await search.reload(typed) }
        }
    }

    /// What's in the middle of the screen when there are no results to list.
    @ViewBuilder private var message: some View {
        if let matches = search.matches {
            if matches.groups.isEmpty {
                ContentUnavailableView(.searchNothing(search.text), systemImage: "magnifyingglass").allowsHitTesting(false)
            }
        } else if let error = search.error {
            LoadFailedView(error: error, isLoading: search.isLoading) { await search.reload(typed) }
        } else if search.isLoading {
            ProgressView(.loading).allowsHitTesting(false)
        } else {
            ContentUnavailableView(.searchHint, systemImage: "magnifyingglass").allowsHitTesting(false)
        }
    }
}

/// The box to type in. There's nothing to do on this screen but type, so it opens ready for that.
private struct SearchBox: ViewModifier {
    @Binding var text: String
    @State private var isTyping = true
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    func body(content: Content) -> some View {
        Group {
            #if os(iOS)
            // Always in view: an iPad otherwise folds it into another magnifying glass. It's under the bar rather than
            // over it, where it hid an iPad's tabs, and had no button that brought them back.
            content
                .searchable(
                    text: $text, isPresented: $isTyping, placement: .navigationBarDrawer(displayMode: .always), prompt: Text(.search)
                )
                .searchPresentationToolbarBehavior(.avoidHidingContent)
                // On a phone, the small title leaves the room over the keyboard to the results.
                .toolbarTitleDisplayMode(horizontalSizeClass == .compact ? .inline : .automatic)
            #elseif os(tvOS)
            // The remote passes over the tabs on its way along them, so it stays on the tab until it's moved down.
            content.searchable(text: $text, prompt: Text(.search))
            #else
            content.searchable(text: $text, isPresented: $isTyping, prompt: Text(.search))
            #endif
        }
        .autocorrectionDisabled()
    }
}

/// The first few results of one kind, under its name and how many there are, with a link to the rest.
private struct SearchSection: View {
    let group: SearchGroup
    let text: String

    var body: some View {
        #if os(tvOS)
        // In a row of its own, which takes no focus, the first heading would keep Up from getting to the search box.
        Section {
            rows
        } header: {
            SearchHeading(group: group)
                .foregroundStyle(Color.primary)
                .padding(.bottom, 12)
        }
        #else
        // A row, as the headings of the places and of an artist's shows are. A Mac draws a section's header as a thin
        // gray bar with a line under it.
        SearchHeading(group: group)
            .padding(.top, 12)
            .listRowSeparatorHidden()
        rows
        #endif
    }

    @ViewBuilder private var rows: some View {
        ForEach(group.results) { SearchResultRow(result: $0) }
        if group.hasMore {
            RouteLink(.viewAll, route: .searchResults(SearchFilter(text: text, kind: group.kind)))
                .accessibilityIdentifier("search-all-\(group.kind)")
        }
    }
}

/// A kind's name, and how many there are of it. At accessibility text sizes the number goes under the name, which then
/// has the row's width.
private struct SearchHeading: View {
    let group: SearchGroup
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let layout =
            dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: .readable(12)))
        layout {
            SectionHeading(group.kind.title)
            Text(group.count, format: .number.locale(AppLanguage.locale))
                .font(.title3)
                .monospacedDigit()
                .foregroundStyle(.secondaryText)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Every result of one kind, a page at a time. It opens with what was searched for, as an artist's shows open with the
/// artist.
struct SearchResultList: View {
    let filter: SearchFilter
    @State private var feed = Feeds.search()

    var body: some View {
        FeedList(feed: feed, filter: filter, emptyTitle: .searchNothing(filter.text), systemImage: "magnifyingglass") { results in
            DetailHeader(eyebrow: Text(filter.kind.title), title: filter.text)
                .padding(.vertical, 4)
                .listRowSeparatorHidden()
            ForEach(results) { SearchResultRow(result: $0) }
        }
        .detailTitle(filter.text, subtitle: filter.kind.title)
    }
}

/// One result. What it opens has its name, so its words say what tells it from others like it: where a venue is, what a
/// place serves, when and where a show was, or what a post or an episode is about.
struct SearchResultRow: View {
    let result: SearchResult

    var body: some View {
        switch result {
        case .artist(let artist):
            RouteLink(.artist(slug: artist.slug, name: artist.name)) {
                NamedRow(name: artist.name, template: artist.appleMusic?.artwork?.fragments.artwork_artwork.template) {
                    RowLabel(title: artist.name)
                }
            }
            .accessibilityIdentifier("artist-\(artist.slug)")
        case .venue(let venue):
            RouteLink(.venue(slug: venue.slug, name: venue.name)) {
                NamedRow(name: venue.name) {
                    RowLabel(title: venue.name, detail: Place.name(city: venue.city, state: venue.state))
                }
            }
            .accessibilityIdentifier("venue-\(venue.slug)")
        case .place(let place):
            PlaceLink(place: place, isFound: true)
        case .show(let show):
            RouteLink(.show(id: show.id, title: show.headline)) {
                let artist = show.artists.first
                NamedRow(
                    name: artist?.name ?? show.headline,
                    template: artist?.appleMusic?.artwork?.fragments.artwork_artwork.template
                ) {
                    // Results come best match first, not by month, so each says its whole date.
                    RowLabel(
                        eyebrow: Text(show.venueDay.formatted(.showDay)), title: show.headline,
                        detail: [show.venue.name, show.venue.city].compactMap(\.self).joined(separator: ", "))
                }
            }
            .accessibilityIdentifier("show-\(show.id)")
        case .video(let video):
            VideoLink(video: video)
        case .post(let post):
            RouteLink(.post(slug: post.slug, title: post.title)) {
                RowLabel(
                    eyebrow: post.date.map { Text(Date(apiTimestamp: $0), format: .postedDate) }, title: post.title,
                    detail: post.summary, detailLineLimit: 2
                )
                .padding(.vertical, 4)
            }
            .accessibilityIdentifier("post-\(post.slug)")
        case .podcast(let episode):
            RouteLink(.podcast(id: episode.id, title: episode.title)) {
                RowLabel(
                    eyebrow: Text(
                        posted: episode.date.map { Date(apiTimestamp: $0).formatted(.postedDate) },
                        length: EpisodeText.length(seconds: episode.audio?.duration, width: .abbreviated)),
                    title: episode.title, detail: EpisodeText.preview(of: episode.description), detailLineLimit: 2
                )
                .padding(.vertical, 4)
            }
            .accessibilityIdentifier("podcast-\(episode.id)")
        }
    }
}

/// A row with an artist's picture, or initials, before its words. At accessibility text sizes the picture goes above
/// the words, which then have the row's width, as in the show lists.
private struct NamedRow<Words: View>: View {
    let name: String
    var template: ArtworkTemplate?
    @ViewBuilder let words: Words
    @ScaledMetric(relativeTo: .body) private var scaledPictureSize: CGFloat = .readable(44)
    @Environment(\.displayScale) private var displayScale
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// The picture grows with the text, but not so much that it crowds the list.
    private var pictureSize: CGFloat { min(scaledPictureSize, .readable(72)) }

    var body: some View {
        let layout =
            dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: .readable(12)))
        layout {
            NamePicture(name: name, artwork: template?.filling(square: pictureSize, scale: displayScale), size: pictureSize)
            words
        }
    }
}

#Preview {
    NavigationStack { SearchScreen() }
}
