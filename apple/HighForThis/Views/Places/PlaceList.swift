import SwiftUI

#if !os(tvOS)
/// The restaurants and bars we like: a map of them, and the cuisines and neighborhoods to browse them by.
struct PlacesScreen: View {
    private let deepLink: DeepLinkStackRequest?
    @State private var kind: PlaceKind
    @Environment(PlaceSelection.self) private var selection
    @State private var height: CGFloat = 0
    @Environment(PlaceFeed.self) private var feed

    init(deepLink: DeepLinkStackRequest? = nil) {
        self.deepLink = deepLink
        _kind = State(initialValue: deepLink?.placeKind ?? .all)
    }

    var body: some View {
        let places = feed.items.ofKind(kind)
        let browsing = PlaceTermKind.allCases
            .map { (kind: $0, terms: places.termCounts($0, locale: AppLanguage.locale)) }
            .filter { !$0.terms.isEmpty }
        ScrollView {
            if !feed.items.isEmpty {
                VStack(alignment: .leading, spacing: 24) {
                    picker
                    PlacesMap(places: places, screenHeight: height, open: selection.open)
                    ForEach(browsing, id: \.kind) { section in
                        PlaceTerms(kind: section.kind, terms: section.terms, places: kind)
                    }
                    if places.isEmpty {
                        ContentUnavailableView(.noPlaces, systemImage: "mappin.slash")
                    } else if browsing.isEmpty {
                        LazyVStack(alignment: .leading, spacing: 12) {
                            ForEach(places) { place in
                                PlaceRow(place: place) { selection.open([place]) }
                                Divider()
                            }
                        }
                    } else {
                        RouteLink(.places(kind, PlaceFilters())) {
                            Text(.viewAllPlaces(places.count))
                                .fontWeight(.semibold)
                                .foregroundStyle(.accentText)
                                .frame(minHeight: 30)
                        }
                        .buttonStyle(.bordered)
                        .buttonBorderShape(.capsule)
                        .accessibilityIdentifier("view-all-places")
                    }
                }
                .padding()
            }
        }
        .onGeometryChange(for: CGFloat.self) {
            $0.size.height
        } action: {
            height = $0
        }
        .feedStates(feed, filter: .all, emptyTitle: .noPlaces, systemImage: "mappin.slash", shared: true)
        .navigationTitle(inAppLanguage: .places)
        #if os(iOS)
        // The map has SwiftUI give the bar an appearance of its own, whose large title is in the system's type.
        .toolbarBackgroundVisibility(.automatic, for: .navigationBar)
        #endif
        .onChange(of: deepLink) { _, request in
            if let linked = request?.placeKind { kind = linked }
        }
    }

    private var picker: some View {
        Picker(.places, selection: $kind) {
            ForEach(PlaceKind.allCases, id: \.self) { Text($0.title).tag($0) }
        }
        .pickerStyle(.segmented)
        .labelsHidden()
        .accessibilityIdentifier("place-kind")
    }
}

extension PlaceKind {
    fileprivate var title: LocalizedStringResource {
        switch self {
        case .all: .all
        case .eats: .eats
        case .drinks: .drinks
        }
    }
}

/// The cuisines or the neighborhoods, each with how many places it has.
private struct PlaceTerms: View {
    let kind: PlaceTermKind
    let terms: [PlaceTermCount]
    let places: PlaceKind

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeading(kind == .cuisine ? .cuisines : .neighborhoods)
            FlowLayout(spacing: 8, lineSpacing: 8, alignment: .leading) {
                ForEach(terms, id: \.term) { item in
                    RouteLink(.places(places, PlaceFilters().with(kind, item.term.slug))) {
                        HStack(spacing: 6) {
                            Text(item.term.name)
                            Text(item.count, format: .number.locale(AppLanguage.locale))
                                .foregroundStyle(.secondaryText)
                        }
                        .font(.subheadline.weight(.medium))
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .frame(minHeight: 44)
                        .background(.fill.quaternary, in: .capsule)
                        .contentShape(.capsule)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(Text(verbatim: "\(item.term.name), \(String(inAppLanguage: .placeCount(item.count)))"))
                    .accessibilityIdentifier("\(kind.rawValue)-\(item.term.slug)")
                }
            }
        }
    }
}

/// The places of a cuisine, a neighborhood or both, or every one of them by its neighborhood.
struct PlaceList: View {
    let kind: PlaceKind
    @State private var chosen: PlaceFilters
    @Environment(PlaceSelection.self) private var selection
    @State private var height: CGFloat = 0
    @Environment(PlaceFeed.self) private var feed

    init(kind: PlaceKind, filters: PlaceFilters) {
        self.kind = kind
        _chosen = State(initialValue: filters)
    }

    var body: some View {
        let places = feed.items.ofKind(kind)
        let filters = chosen.known(in: places)
        let shown = places.matching(filters)
        List {
            if !places.isEmpty {
                PlaceFilterMenus(places: places, filters: filters) { chosen = $0 }
                    .listRowSeparatorHidden()
                PlacesMap(places: shown, screenHeight: height, open: selection.open)
                    .listRowSeparatorHidden()
                if shown.isEmpty {
                    ContentUnavailableView(.noMatchingPlaces, systemImage: "mappin.slash")
                        .listRowSeparatorHidden()
                } else if filters.isEmpty {
                    groups(places.byNeighborhood(locale: AppLanguage.locale))
                } else {
                    Text(.placeCount(shown.count))
                        .font(.subheadline)
                        .foregroundStyle(.secondaryText)
                        .listRowSeparatorHidden()
                    rows(shown)
                }
            } else if !feed.items.isEmpty {
                // There are places, but none of this kind. The feed says so itself when it has none at all.
                ContentUnavailableView(.noPlaces, systemImage: "mappin.slash")
                    .listRowSeparatorHidden()
            }
        }
        .listStyle(.plain)
        .onGeometryChange(for: CGFloat.self) {
            $0.size.height
        } action: {
            height = $0
        }
        .feedStates(feed, filter: .all, emptyTitle: .noPlaces, systemImage: "mappin.slash", shared: true)
        .navigationTitle(inAppLanguage: kind == .all ? .places : kind.title)
        #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
        #endif
    }

    /// Without any neighborhoods there's only the list.
    @ViewBuilder private func groups(_ groups: [PlaceGroup]) -> some View {
        ForEach(groups) { group in
            if groups.count > 1 || group.neighborhood != nil {
                heading(of: group)
                    .padding(.top, 12)
                    .listRowSeparatorHidden()
            }
            rows(group.places)
        }
    }

    private func heading(of group: PlaceGroup) -> some View {
        let count = Text(.placeCount(group.places.count))
        return if let neighborhood = group.neighborhood {
            SectionHeading(verbatim: neighborhood.name, note: count)
        } else {
            SectionHeading(.elsewhere, note: count)
        }
    }

    private func rows(_ places: [PlaceSummary]) -> some View {
        ForEach(places) { place in
            PlaceRow(place: place) { selection.open([place]) }
        }
    }
}

/// A menu for each of the filters, with only what the other one leaves, and a button that clears both.
private struct PlaceFilterMenus: View {
    let places: [PlaceSummary]
    let filters: PlaceFilters
    let choose: (PlaceFilters) -> Void

    var body: some View {
        FlowLayout(spacing: 8, lineSpacing: 8, alignment: .leading) {
            ForEach(PlaceTermKind.allCases, id: \.self) { kind in
                let choices = places.choices(kind, filters, locale: AppLanguage.locale)
                if !choices.isEmpty { menu(kind, choices) }
            }
            if !filters.isEmpty {
                Button {
                    choose(PlaceFilters())
                } label: {
                    Text(.clearFilters)
                        .foregroundStyle(.accentText)
                        .frame(minHeight: 44)
                        .contentShape(.rect)
                }
                .accessibilityIdentifier("clear-filters")
            }
        }
        .font(.subheadline.weight(.medium))
        .buttonStyle(.borderless)
    }

    private func menu(_ kind: PlaceTermKind, _ choices: [PlaceTerm]) -> some View {
        let all = String(inAppLanguage: kind == .cuisine ? .allCuisines : .allNeighborhoods)
        let title: LocalizedStringResource = kind == .cuisine ? .cuisine : .neighborhood
        let current = choices.first { $0.slug == filters[kind] }?.name ?? all
        return Menu {
            Picker(
                title,
                selection: Binding {
                    filters[kind]
                } set: {
                    choose(filters.with(kind, $0))
                }
            ) {
                Text(all).tag(String?.none)
                ForEach(choices, id: \.self) { Text($0.name).tag(String?.some($0.slug)) }
            }
            .pickerStyle(.inline)
            .labelsHidden()
        } label: {
            HStack(spacing: 6) {
                Text(current)
                Image(systemName: "chevron.down").imageScale(.small)
            }
            .foregroundStyle(filters[kind] == nil ? AnyShapeStyle(Color.primary) : AnyShapeStyle(.accentText))
            .padding(.horizontal, 14)
            .frame(minHeight: 44)
            .background(.fill.quaternary, in: .capsule)
            .contentShape(.capsule)
        }
        #if os(macOS)
        // A Mac's menu would otherwise drop the label's shape and add an arrow of its own.
        .menuStyle(.button)
        .buttonStyle(.plain)
        .menuIndicator(.hidden)
        #endif
        .accessibilityLabel(title)
        .accessibilityValue(current)
        .accessibilityIdentifier("filter-\(kind.rawValue)")
    }
}

private struct PlaceRow: View {
    let place: PlaceSummary
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            RowLabel(eyebrow: Text(place.about()), title: place.title, detail: place.singleLineAddress)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("place-\(place.slug)")
    }
}

extension PlaceSummary {
    /// What it is, and where: "Restaurant · Pizza · Williamsburg". A list of places that have a term in common leaves
    /// that out.
    func about(leavingOut shared: PlaceTermKind? = nil) -> String {
        let terms = PlaceTermKind.allCases.filter { $0 != shared }.compactMap { term($0)?.name }
        return ([String(inAppLanguage: isBar ? .bar : .restaurant)] + terms).joined(separator: " · ")
    }
}

/// What a row or a pin opened: a place, or the ones at the same spot.
struct OpenedPlaces: Identifiable {
    let id: [String]

    init(_ places: [PlaceSummary]) { id = places.map(\.id) }
}

/// A window has one place sheet, which an incoming link can dismiss from either Places screen.
@Observable
final class PlaceSelection {
    var opened: OpenedPlaces?

    func open(_ places: [PlaceSummary]) { opened = OpenedPlaces(places) }
}

/// All there is to say about a place, or the ones at the same spot to choose from.
struct PlaceSheet: View {
    @State private var ids: [String]
    @Environment(PlaceFeed.self) private var feed
    @Environment(\.dismiss) private var dismiss

    init(ids: [String]) {
        _ids = State(initialValue: ids)
    }

    var body: some View {
        // The feed's own, so a refresh changes what's open, and closes it when it's gone.
        let idSet = Set(ids)
        let places = feed.items.filter { idSet.contains($0.id) }
        NavigationStack {
            ScrollView {
                if places.count > 1 {
                    VStack(alignment: .leading, spacing: 12) {
                        SectionHeading(.placeCount(places.count))
                        ForEach(places) { place in
                            PlaceRow(place: place) { ids = [place.id] }
                            Divider()
                        }
                    }
                    .padding(.horizontal, 24)
                    .padding(.bottom, 24)
                } else if let place = places.first {
                    detail(place)
                }
            }
            #if os(macOS)
            // Its buttons are at the bottom, so nothing keeps the text off the top.
            .contentMargins(.top, 24, for: .scrollContent)
            #endif
            .accessibilityIdentifier("place-sheet")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(.done) { dismiss() }
                }
            }
        }
        .onChange(of: places.isEmpty, initial: true) { _, isGone in
            if isGone { dismiss() }
        }
        #if os(macOS)
        .frame(minWidth: 400, minHeight: 280)
        #else
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        // Over the map, the system's glass leaves too little contrast to read by.
        .presentationBackground(.background)
        #endif
    }

    private func detail(_ place: PlaceSummary) -> some View {
        DetailHeader(eyebrow: Text(place.about()), title: place.title) {
            if let description = place.description {
                // It's in English whatever language the app is in, and VoiceOver reads it in English.
                Text(english(description))
            }
            if let address = place.address {
                Text(address)
                    .foregroundStyle(.secondaryText)
                    .selectableText()
            }
            DetailLinks {
                if let maps = place.mapsURL {
                    WebsiteButton(title: .openInMaps, destination: maps)
                        .accessibilityIdentifier("place-open-in-maps")
                }
                if let website = place.website {
                    WebsiteButton(title: .website, destination: website)
                        .accessibilityIdentifier("place-website")
                }
            }
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 24)
    }

    private func english(_ words: String) -> AttributedString {
        var text = AttributedString(words)
        text.languageIdentifier = "en"
        return text
    }
}
#endif
