import HighForThisAPI
import SwiftUI

struct ShowList: View {
    let kind: ShowKind
    var artist: String?
    var venue: String?
    /// The artist's or the venue's name, which their shows open with, as a detail screen opens with its title.
    var name: String?
    private let deepLink: DeepLinkStackRequest?
    private let openScreens: OpenScreens?
    @State private var year: Int?
    @State private var feed = Feeds.shows()
    @Environment(\.historyHasATab) private var historyHasATab

    init(
        kind: ShowKind, artist: String? = nil, venue: String? = nil, year: Int? = nil, name: String? = nil,
        deepLink: DeepLinkStackRequest? = nil, openScreens: OpenScreens? = nil
    ) {
        self.kind = kind
        self.artist = artist
        self.venue = venue
        self.name = name
        self.deepLink = deepLink
        self.openScreens = openScreens
        _year = State(initialValue: deepLink?.year ?? year)
    }

    private var filter: ShowFilter { ShowFilter(kind: kind, artist: artist, venue: venue, year: year) }

    var body: some View {
        titled(
            FeedList(
                feed: feed,
                filter: filter,
                emptyTitle: kind == .upcoming ? .noRecommendedShows : .noShows,
                systemImage: "music.mic"
            ) { shows in
                if let name {
                    // Whose shows these are, and which of them, which the History tab's own title doesn't say.
                    DetailHeader(eyebrow: Text(title), title: name)
                        .padding(.vertical, 4)
                        .listRowSeparatorHidden()
                } else {
                    PageTitle(title)
                }
                #if os(tvOS) || os(watchOS)
                // A tvOS toolbar button shows neither the selected year nor the filter's accessibility label.
                if showsYearFilter {
                    yearFilter
                        .spacedListRow()
                }
                #endif
                ShowMonthSections(shows: shows, filter: filter)
            }
        )
        .linkedYear(deepLink, selection: $year)
        .onChange(of: year, initial: true) { openScreens?.year = year }
        #if !os(tvOS) && !os(watchOS)
        .toolbar {
            if showsHistoryLink {
                ToolbarItem {
                    RouteLink(.shows(ShowFilter(kind: .history), name: nil)) {
                        Label(.showHistory, systemImage: "clock.arrow.circlepath")
                    }
                    .accessibilityIdentifier("show-history")
                }
            }
            if showsStatsLink {
                ToolbarItem {
                    RouteLink(.stats(.artists)) {
                        Label(.showStatsTitle, systemImage: "chart.bar.xaxis")
                    }
                    .accessibilityIdentifier("show-stats")
                }
            }
            if showsYearFilter {
                ToolbarItem { yearFilter }
            }
        }
        #endif
    }

    private var title: LocalizedStringResource {
        #if os(watchOS)
        kind == .upcoming ? .shows : .showHistory
        #else
        kind == .upcoming ? .recommendedShows : .showHistoryTitle
        #endif
    }

    /// An artist's or a venue's shows have the name for a title, and which shows they are under it.
    @ViewBuilder private func titled(_ list: some View) -> some View {
        if let name {
            list.detailTitle(name, subtitle: title)
        } else {
            list.pageTitle(title)
        }
    }

    /// The Shows tab links to the history where that has no tab of its own.
    private var showsHistoryLink: Bool {
        kind == .upcoming && artist == nil && venue == nil && !historyHasATab
    }

    /// The history links to the stats where they have no tab of their own, as the website's history links to its.
    private var showsStatsLink: Bool {
        filter.isByYear && !historyHasATab
    }

    private var showsYearFilter: Bool {
        kind == .history && (!feed.years.isEmpty || year != nil)
    }

    /// The History tab's menu has only years, so it never loads them all.
    private var yearFilter: some View {
        YearFilter(years: feed.years, selection: yearSelection, includesAllYears: !filter.isByYear)
    }

    /// The History tab shows the most recent year until another is chosen, and choosing it again goes back to that.
    private var yearSelection: Binding<Int?> {
        guard filter.isByYear else { return $year }
        return Binding {
            year ?? feed.years.first
        } set: { selection in
            year = selection == feed.years.first ? nil : selection
        }
    }
}

#Preview {
    NavigationStack { ShowList(kind: .upcoming) }
}
