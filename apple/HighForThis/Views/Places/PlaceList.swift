import SwiftUI

/// The restaurants and bars we like: a map of them, and the cuisines and neighborhoods to browse them by.
struct PlacesScreen: View {
    private let deepLink: DeepLinkStackRequest?
    @State private var kind: PlaceKind
    #if !os(tvOS)
    @Environment(PlaceSelection.self) private var selection
    @State private var height: CGFloat = 0
    #endif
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
        screen(places, browsing)
            .feedStates(feed, filter: .all, emptyTitle: .noPlaces, systemImage: "mappin.slash", shared: true)
            .onChange(of: deepLink) { _, request in
                if let linked = request?.placeKind { kind = linked }
            }
    }

    private typealias Browsing = [(kind: PlaceTermKind, terms: [PlaceTermCount])]

    #if os(tvOS)
    private func screen(_ places: [PlaceSummary], _ browsing: Browsing) -> some View {
        BesidePlacesMap(places: places, all: feed.items) {
            ScrollView {
                if !feed.items.isEmpty {
                    VStack(alignment: .leading, spacing: 36) {
                        DetailHeader(title: String(inAppLanguage: .places), opensSection: true) {
                            picker.fixedSize()
                        }
                        // Ahead of the terms, which the remote goes through a line at a time.
                        if !browsing.isEmpty { viewAll(places.count) }
                        sections(places, browsing)
                    }
                    .padding()
                }
            }
        }
    }
    #else
    private func screen(_ places: [PlaceSummary], _ browsing: Browsing) -> some View {
        ScrollView {
            if !feed.items.isEmpty {
                VStack(alignment: .leading, spacing: 24) {
                    #if os(macOS)
                    let choices = ChoiceBar(
                        title: .places, choices: PlaceKind.allCases.map { (value: $0, name: $0.title) }, selection: $kind
                    )
                    .accessibilityIdentifier("place-kind")
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 16) {
                            PageTitle(.places)
                            choices
                        }
                        VStack(alignment: .leading, spacing: 12) {
                            PageTitle(.places)
                            choices
                        }
                    }
                    #else
                    picker
                    #endif
                    PlacesMap(places: places, screenHeight: height, open: selection.open)
                    sections(places, browsing)
                    if !browsing.isEmpty { viewAll(places.count) }
                }
                #if os(macOS)
                .macPage()
                #else
                .padding()
                #endif
            }
        }
        .onGeometryChange(for: CGFloat.self) {
            $0.size.height
        } action: {
            height = $0
        }
        .pageTitle(.places)
        #if os(iOS)
        // The map has SwiftUI give the bar an appearance of its own, whose large title is in the system's type.
        .toolbarBackgroundVisibility(.automatic, for: .navigationBar)
        #endif
    }
    #endif

    /// The terms to browse by, or the places themselves when they have none.
    @ViewBuilder private func sections(_ places: [PlaceSummary], _ browsing: Browsing) -> some View {
        ForEach(browsing, id: \.kind) { section in
            PlaceTerms(kind: section.kind, terms: section.terms, places: kind)
        }
        if places.isEmpty {
            ContentUnavailableView(.noPlaces, systemImage: "mappin.slash")
        } else if browsing.isEmpty {
            #if os(macOS)
            RowGrid {
                ForEach(places) { PlaceLink(place: $0) }
            }
            #else
            LazyVStack(alignment: .leading, spacing: .readable(12)) {
                ForEach(places) { place in
                    PlaceLink(place: place)
                    #if !os(tvOS)
                    Divider()
                    #endif
                }
            }
            #endif
        }
    }

    private func viewAll(_ count: Int) -> some View {
        RouteLink(.places(kind, PlaceFilters())) {
            Text(.viewAllPlaces(count))
                .fontWeight(.semibold)
                #if !os(tvOS)
            // On tvOS, the focus effect sets the colors.
            .foregroundStyle(.accentText)
                #endif
                .frame(minHeight: 30)
        }
        .pillButton()
        .accessibilityIdentifier("view-all-places")
    }

    #if !os(macOS)
    private var picker: some View {
        Picker(.places, selection: $kind) {
            ForEach(PlaceKind.allCases, id: \.self) { Text($0.title).tag($0) }
        }
        .pickerStyle(.segmented)
        .labelsHidden()
        .accessibilityIdentifier("place-kind")
    }
    #endif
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
            FlowLayout(spacing: .readable(8), lineSpacing: .readable(8), alignment: .leading) {
                ForEach(terms, id: \.term) { item in
                    RouteLink(.places(places, PlaceFilters().with(kind, item.term.slug))) {
                        HStack(spacing: 6) {
                            if let emoji = item.term.emoji {
                                Text(verbatim: emoji)
                                    .accessibilityHidden(true)
                            }
                            Text(item.term.name)
                            Text(item.count, format: .number.locale(AppLanguage.locale))
                                #if !os(tvOS)
                            // There it would be a dimmer pink, which is too faint on the button.
                            .foregroundStyle(.secondaryText)
                                #endif
                        }
                        .font(.app(.subheadline).weight(.medium))
                        #if !os(tvOS)
                        .chip()
                        #endif
                    }
                    #if os(tvOS)
                    .buttonStyle(.bordered)
                    .buttonBorderShape(.capsule)
                    #else
                    .buttonStyle(.plain)
                    #endif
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
    #if !os(tvOS)
    @Environment(PlaceSelection.self) private var selection
    @State private var height: CGFloat = 0
    #endif
    @Environment(PlaceFeed.self) private var feed

    init(kind: PlaceKind, filters: PlaceFilters) {
        self.kind = kind
        _chosen = State(initialValue: filters)
    }

    var body: some View {
        let places = feed.items.ofKind(kind)
        let filters = chosen.known(in: places)
        let shown = places.matching(filters)
        screen(places, filters, shown)
            .feedStates(feed, filter: .all, emptyTitle: .noPlaces, systemImage: "mappin.slash", shared: true)
    }

    private var title: LocalizedStringResource { kind == .all ? .places : kind.title }

    #if os(tvOS)
    private func screen(_ places: [PlaceSummary], _ filters: PlaceFilters, _ shown: [PlaceSummary]) -> some View {
        BesidePlacesMap(places: shown, all: places) { list(places, filters, shown) }
    }
    #else
    private func screen(_ places: [PlaceSummary], _ filters: PlaceFilters, _ shown: [PlaceSummary]) -> some View {
        list(places, filters, shown)
            .onGeometryChange(for: CGFloat.self) {
                $0.size.height
            } action: {
                height = $0
            }
            .pageTitle(title)
            #if os(iOS)
        .navigationBarTitleDisplayMode(.inline)
            #endif
    }
    #endif

    private func list(_ places: [PlaceSummary], _ filters: PlaceFilters, _ shown: [PlaceSummary]) -> some View {
        PageList {
            PageTitle(title)
            #if os(tvOS)
            if !feed.items.isEmpty {
                // In a row of its own, which takes no focus, the title would keep Up from getting to the top of the list, and
                // so to the tab bar.
                Section {
                    if !places.isEmpty { menus(places, filters) }
                } header: {
                    DetailHeader(title: String(inAppLanguage: title))
                        .foregroundStyle(Color.primary)
                        .padding(.vertical, 12)
                }
            }
            #endif
            if !places.isEmpty {
                #if !os(tvOS)
                menus(places, filters)
                PlacesMap(places: shown, screenHeight: height, open: selection.open)
                    .listRowSeparatorHidden()
                #endif
                if shown.isEmpty {
                    ContentUnavailableView(.noMatchingPlaces, systemImage: "mappin.slash")
                        .listRowSeparatorHidden()
                } else if filters.isEmpty {
                    groups(places.byNeighborhood(locale: AppLanguage.locale))
                } else {
                    Text(.placeCount(shown.count))
                        .font(.app(.subheadline))
                        .foregroundStyle(.secondaryText)
                        .listRowSeparatorHidden()
                    RowGrid { rows(shown) }
                }
            } else if !feed.items.isEmpty {
                // There are places, but none of this kind. The feed says so itself when it has none at all.
                ContentUnavailableView(.noPlaces, systemImage: "mappin.slash")
                    .listRowSeparatorHidden()
            }
        }
    }

    private func menus(_ places: [PlaceSummary], _ filters: PlaceFilters) -> some View {
        PlaceFilterMenus(places: places, filters: filters) { chosen = $0 }
            .listRowSeparatorHidden()
    }

    /// Without any neighborhoods there's only the list.
    @ViewBuilder private func groups(_ groups: [PlaceGroup]) -> some View {
        ForEach(groups) { group in
            if groups.count > 1 || group.neighborhood != nil {
                HeadedRows {
                    rows(group.places)
                } heading: {
                    heading(of: group)
                }
            } else {
                RowGrid { rows(group.places) }
            }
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
            PlaceLink(place: place)
        }
    }
}

/// A menu for each of the filters, with only what the other one leaves, and a button that clears both. On Apple TV each is
/// a row of the list, since there a row takes focus as a whole.
private struct PlaceFilterMenus: View {
    let places: [PlaceSummary]
    let filters: PlaceFilters
    let choose: (PlaceFilters) -> Void

    var body: some View {
        #if os(tvOS)
        controls.spacedListRow()
        #else
        FlowLayout(spacing: 8, lineSpacing: 8, alignment: .leading) { controls }
            .font(.app(.subheadline).weight(.medium))
            .buttonStyle(.borderless)
        #endif
    }

    @ViewBuilder private var controls: some View {
        ForEach(PlaceTermKind.allCases, id: \.self) { kind in
            let choices = places.choices(kind, filters, locale: AppLanguage.locale)
            if !choices.isEmpty { menu(kind, choices) }
        }
        if !filters.isEmpty {
            Button {
                choose(PlaceFilters())
            } label: {
                Text(.clearFilters)
                    #if !os(tvOS)
                .foregroundStyle(.accentText)
                .frame(minHeight: 44)
                .contentShape(.rect)
                    #endif
            }
            .accessibilityIdentifier("clear-filters")
        }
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
            #if os(tvOS)
            LabeledContent {
                Text(current)
            } label: {
                Text(title)
            }
            #else
            HStack(spacing: 6) {
                Text(current)
                Image(systemName: "chevron.down").imageScale(.small)
            }
            .foregroundStyle(filters[kind] == nil ? AnyShapeStyle(Color.primary) : AnyShapeStyle(.accentText))
            .chip()
            #endif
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

/// A place's row in a list or a search. It opens a sheet over them, or on Apple TV, as every row there does, a screen of its
/// own.
struct PlaceLink: View {
    let place: PlaceSummary
    /// Whether a search found it, maybe before the places have loaded, or when they had before it was added.
    var isFound = false
    #if !os(tvOS)
    @Environment(PlaceSelection.self) private var selection
    #endif

    var body: some View {
        #if os(tvOS)
        RouteLink(.place(id: place.id, found: isFound ? place : nil)) { PlaceLabel(place: place) }
            .accessibilityIdentifier("place-\(place.slug)")
        #else
        PlaceRow(place: place) { selection.opened = OpenedPlaces([place], areFound: isFound) }
        #endif
    }
}

/// What a place serves, before its words. At accessibility text sizes the picture goes above them, as an artist's does.
private struct PlaceLabel: View {
    let place: PlaceSummary
    @ScaledMetric(relativeTo: .body) private var scaledPictureSize: CGFloat = .readable(44)
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let layout =
            dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout(spacing: .readable(12)))
        layout {
            // It grows with the text, but not so much that it crowds the list.
            EmojiPicture(emoji: place.emoji, size: min(scaledPictureSize, .readable(72)))
            RowLabel(eyebrow: Text(place.about()), title: place.title, detail: place.singleLineAddress)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(.rect)
    }
}

/// An emoji in the circle that an artist's picture has elsewhere. The words beside it say the same to VoiceOver.
private struct EmojiPicture: View {
    let emoji: String
    let size: CGFloat

    var body: some View {
        Circle()
            .fill(.fill.secondary)
            // As an overlay, it leaves the line under a list's row to start at the words.
            .overlay { Text(verbatim: emoji).font(.system(size: size * 0.5)) }
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}

#if !os(tvOS)
private struct PlaceRow: View {
    let place: PlaceSummary
    let open: () -> Void

    var body: some View {
        Button(action: open) { PlaceLabel(place: place) }
            #if os(macOS)
        .buttonStyle(CardButtonStyle())
            #else
        .buttonStyle(.plain)
            #endif
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("place-\(place.slug)")
    }
}

/// What a row or a pin opened: a place, or the ones at the same spot.
struct OpenedPlaces: Identifiable {
    let id: [String]
    /// What a search found, to show when the places haven't loaded, or had before this one was added.
    let found: [PlaceSummary]

    init(_ places: [PlaceSummary], areFound: Bool = false) {
        id = places.map(\.id)
        found = areFound ? places : []
    }
}

/// A window has one place sheet, which an incoming link can dismiss from either Places screen.
@Observable
final class PlaceSelection {
    var opened: OpenedPlaces?

    func open(_ places: [PlaceSummary]) { opened = OpenedPlaces(places) }
}

/// All there is to say about a place, or the ones at the same spot to choose from.
struct PlaceSheet: View {
    private let found: [PlaceSummary]
    @State private var ids: [String]
    #if os(macOS)
    @State private var contentHeight: CGFloat = 200
    #endif
    @Environment(PlaceFeed.self) private var feed
    @Environment(\.dismiss) private var dismiss

    init(_ opened: OpenedPlaces) {
        found = opened.found
        _ids = State(initialValue: opened.id)
    }

    var body: some View {
        // The feed's own, so a refresh changes what's open, and closes it when it's gone.
        let idSet = Set(ids)
        let listed = feed.items.filter { idSet.contains($0.id) }
        let places = listed.isEmpty ? found : listed
        sheet(of: places)
            .onChange(of: places.isEmpty, initial: true) { _, isGone in
                if isGone { dismiss() }
            }
    }

    #if os(macOS)
    /// As tall as what's in it, up to a height it scrolls at.
    private func sheet(of places: [PlaceSummary]) -> some View {
        ScrollView {
            content(places)
                .onGeometryChange(for: CGFloat.self) {
                    $0.size.height
                } action: {
                    contentHeight = $0
                }
        }
        .scrollBounceBehavior(.basedOnSize)
        .frame(width: 500, height: min(contentHeight, 480))
        .font(.app(.body))
        .background(PageColor())
        .accessibilityIdentifier("place-sheet")
        .toolbar { doneButton }
    }
    #else
    private func sheet(of places: [PlaceSummary]) -> some View {
        NavigationStack {
            ScrollView { content(places) }
                .accessibilityIdentifier("place-sheet")
                .toolbar { doneButton }
        }
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        // Over the map, the system's glass leaves too little contrast to read by.
        .presentationBackground(.background)
    }
    #endif

    private var doneButton: some ToolbarContent {
        ToolbarItem(placement: .confirmationAction) {
            Button(.done) { dismiss() }
        }
    }

    @ViewBuilder private func content(_ places: [PlaceSummary]) -> some View {
        Group {
            if places.count > 1 {
                VStack(alignment: .leading, spacing: 12) {
                    SectionHeading(.placeCount(places.count))
                    ForEach(places) { place in
                        PlaceRow(place: place) { ids = [place.id] }
                        #if !os(macOS)
                        Divider()
                        #endif
                    }
                }
            } else if let place = places.first {
                PlaceHeader(place: place)
            }
        }
        .padding(.horizontal, 24)
        .padding(.bottom, 24)
        #if os(macOS)
        .padding(.top, 24)
        #endif
    }
}
#endif

/// A place's picture and name, over its details, or on a Mac, with the picture beside them.
private struct PlaceTitle<Details: View>: View {
    let place: PlaceSummary
    @ViewBuilder let details: Details

    var body: some View {
        #if os(macOS)
        let layout = AnyLayout(HStackLayout(alignment: .top, spacing: 20))
        #else
        let layout = AnyLayout(VStackLayout(alignment: .leading, spacing: 16))
        #endif
        layout {
            EmojiPicture(emoji: place.emoji, size: .readable(64))
            DetailHeader(eyebrow: Text(place.about()), title: place.title) { details }
        }
    }
}

/// A place's name, and all there is to say about it.
private struct PlaceHeader: View {
    let place: PlaceSummary

    var body: some View {
        PlaceTitle(place: place) {
            if let description = place.description {
                // It's in English whatever language the app is in, and VoiceOver reads it in English.
                Text(englishDescription(description))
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
    }
}

private func englishDescription(_ words: String) -> AttributedString {
    var text = AttributedString(words)
    text.languageIdentifier = "en"
    return text
}

#if os(tvOS)
/// A place on a screen of its own, laid out as a venue's is. tvOS has no Maps app, so its map says where the place is.
struct PlaceDetail: View {
    let id: String
    /// What a search found, to show when the places haven't loaded, or had before this one was added.
    let found: PlaceSummary?
    @Environment(PlaceFeed.self) private var feed

    var body: some View {
        // The feed's own, so a refresh changes what's open.
        let listed = feed.items.first { $0.id == id }
        if let found {
            details(of: listed ?? found)
        } else {
            Group {
                if let listed {
                    details(of: listed)
                } else if feed.filter == .all, !feed.items.isEmpty {
                    NotFoundView()
                } else {
                    Color.clear
                }
            }
            .feedStates(feed, filter: .all, emptyTitle: .noPlaces, systemImage: "mappin.slash", shared: true)
        }
    }

    private func details(of place: PlaceSummary) -> some View {
        let blocks = place.descriptionBlocks
        return ScrollView {
            VStack(alignment: .leading, spacing: 32) {
                DetailIntro(hero: hero(of: place)) {
                    Group {
                        if blocks.count > 1 {
                            PlaceTitle(place: place) { EmptyView() }
                        } else {
                            PlaceHeader(place: place)
                        }
                    }
                    .focusableForReading()
                    .accessibilityIdentifier("place-detail")
                }
                if blocks.count > 1 {
                    ForEach(blocks, id: \.startIndex) { block in
                        Text(englishDescription(String(block)))
                            .fixedSize(horizontal: false, vertical: true)
                            .focusableForReading()
                    }
                    if let address = place.address {
                        Text(address)
                            .foregroundStyle(.secondaryText)
                            .focusableForReading()
                            .accessibilityIdentifier("place-address")
                    }
                }
            }
            .padding(24)
        }
    }

    private func hero(of place: PlaceSummary) -> DetailHero? {
        place.coordinate.map {
            .map(name: place.title, coordinate: $0, systemImage: place.isBar ? "wineglass.fill" : "fork.knife")
        }
    }
}
#endif
