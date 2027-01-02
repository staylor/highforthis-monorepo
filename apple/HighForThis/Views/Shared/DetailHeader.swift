import CoreLocation
import SwiftUI

extension Text {
    /// A line over a title that says what or when it is, as the website's pages have over theirs: small capitals in
    /// the accent color.
    func eyebrowStyle() -> some View {
        font(.app(.caption).weight(.bold))
            .tracking(1)
            .textCase(.uppercase)
            .foregroundStyle(.rowAccent)
    }
}

/// What a detail screen opens with, as each of the website's pages does: a line saying what or when it is, its title,
/// and what goes with them, such as an address or links.
struct DetailHeader<Details: View>: View {
    @Environment(DetailHeaderVisibility.self) private var visibility: DetailHeaderVisibility?
    // DetailIntro reuses one header in several layouts. Xcode 26 copies a UUID stored in @State
    // into each layout, whereas a namespace belongs to the header's place in the view hierarchy.
    @Namespace private var id
    private let eyebrow: Text?
    private let title: String
    private let opensSection: Bool
    private let details: Details

    /// `opensSection` sets the title in the website's title type, as the pages that open its sections have theirs.
    init(eyebrow: Text? = nil, title: String, opensSection: Bool = false, @ViewBuilder details: () -> Details) {
        self.eyebrow = eyebrow
        self.title = title
        self.opensSection = opensSection
        self.details = details()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                eyebrow?
                    .eyebrowStyle()
                    .fixedSize(horizontal: false, vertical: true)
                Text(title.uppercased(with: AppLanguage.locale))
                    #if os(watchOS)
                .font(.app(.title3).bold())
                    #else
                .font(opensSection ? .sectionTitle : .app(.title).weight(.black))
                // Any larger, and the title type's wide letters would break a long word over two lines on a phone.
                .dynamicTypeSize(...(opensSection ? .xxxLarge : .accessibility5))
                    #endif
                    #if os(macOS)
                // In a narrow window a translated page title can need two lines even at half size.
                .lineLimit(opensSection ? 2 : nil)
                .minimumScaleFactor(opensSection ? 0.5 : 1)
                #endif
                .fixedSize(horizontal: false, vertical: true)
                // In capitals on the screen, but not to VoiceOver.
                .accessibilityLabel(title)
                .accessibilityAddTraits(.isHeader)
            }
            details
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background {
            // The bar has the title while the header isn't on screen. The bar is glass, which shows what's under it,
            // so the header counts as on screen until it's this far past the bar's edge, where its title is clear of
            // the bar's.
            Color.clear
                .padding(.bottom, -48)
                .onScrollVisibilityChange(threshold: 0.01) { visibility?.setVisible($0, for: id) }
                .onDisappear { visibility?.setVisible(false, for: id) }
        }
    }
}

extension DetailHeader where Details == EmptyView {
    init(eyebrow: Text? = nil, title: String) {
        self.init(eyebrow: eyebrow, title: title) { EmptyView() }
    }
}

/// The heading over a section of a screen, as the website heads one: its name in heavy capitals, with a note under it,
/// such as how many there are.
struct SectionHeading: View {
    private let heading: String
    private let note: Text?

    init(_ title: LocalizedStringResource, note: Text? = nil) {
        self.init(verbatim: String(inAppLanguage: title), note: note)
    }

    /// A heading that isn't one of the app's own words, such as the name of a neighborhood.
    init(verbatim heading: String, note: Text? = nil) {
        self.heading = heading
        self.note = note
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(heading.uppercased(with: AppLanguage.locale))
                .font(.app(.title3).weight(.black))
                .accessibilityLabel(heading)
                .accessibilityAddTraits(.isHeader)
            note?
                .font(.app(.subheadline))
                .foregroundStyle(.secondaryText)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Some of a list's rows, under a heading such as a `SectionHeading`, and after them, a link to the rest when there are
/// more.
struct HeadedRows<Rows: View, Heading: View, More: View>: View {
    private let rows: Rows
    private let heading: Heading
    private let more: More

    init(@ViewBuilder rows: () -> Rows, @ViewBuilder heading: () -> Heading, @ViewBuilder more: () -> More) {
        self.rows = rows()
        self.heading = heading()
        self.more = more()
    }

    var body: some View {
        #if os(tvOS)
        // In a row of its own, which takes no focus, a list's first heading would keep Up from getting to what's over the
        // list, such as the tab bar.
        Section {
            rows
            more
        } header: {
            heading
                .foregroundStyle(Color.primary)
                .spacedSectionHeader()
        }
        #elseif os(watchOS)
        Section {
            rows
            more
        } header: {
            heading
        }
        #else
        // A row, since a Mac draws a section's header as a thin gray bar with a line under it.
        heading
            .padding(.top, 12)
            .listRowSeparatorHidden()
        RowGrid { rows }
        more
        #endif
    }
}

extension HeadedRows where More == EmptyView {
    init(@ViewBuilder rows: () -> Rows, @ViewBuilder heading: () -> Heading) {
        self.init(rows: rows, heading: heading) { EmptyView() }
    }
}

/// The picture or map a detail screen opens with.
enum DetailHero {
    case artwork(ArtworkTemplate)
    case map(name: String, coordinate: CLLocationCoordinate2D, systemImage: String = "music.note.house.fill")
}

/// The top of a detail screen's list: its picture or map, and its header. Where there's room they're side by side,
/// as the website lays them out, and in a narrow Mac window the picture is over the header. On a phone, and at the
/// largest text sizes, it's over the header too, from edge to edge.
struct DetailIntro<Header: View>: View {
    #if !os(watchOS)
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    #endif
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.displayScale) private var displayScale
    private let hero: DetailHero?
    private let header: Header

    /// The side of the square the hero fills where it's beside the header
    private let squareSide: CGFloat = .readable(260)
    /// The most the hero is tall where it's across the screen
    private let maximumHeight: CGFloat = 440

    init(hero: DetailHero?, @ViewBuilder header: () -> Header) {
        self.hero = hero
        self.header = header()
    }

    var body: some View {
        #if os(watchOS)
        header
        if case .map(let name, let coordinate, _) = hero {
            VenueMap(name: name, coordinate: coordinate)
        }
        #else
        if let hero, horizontalSizeClass == .regular, !dynamicTypeSize.isAccessibilitySize {
            // A Mac's window has the regular size class however narrow it is.
            ViewThatFits(in: .horizontal) {
                #if os(macOS)
                // In a small window, a smaller picture leaves the name room for its long words.
                beside(hero, side: squareSide, headerWidth: 300)
                beside(hero, side: 150)
                #else
                beside(hero, side: squareSide)
                #endif
                VStack(alignment: .leading, spacing: 16) {
                    view(of: hero, isSquare: false)
                        .frame(maxWidth: maximumHeight)
                        .clipShape(.rect(cornerRadius: 12))
                    header
                }
            }
            .padding(.vertical, 8)
            #if os(macOS)
            .padding(.bottom, 8)
            #endif
            .listRowSeparatorHidden()
        } else {
            if let hero {
                view(of: hero, isSquare: false)
                    #if os(tvOS)
                .clipShape(.rect(cornerRadius: 12))
                    #endif
                    .listRowInsets(EdgeInsets())
                    .listRowSeparatorHidden()
            }
            header
                .padding(.vertical, 4)
                .listRowSeparatorHidden()
        }
        #endif
    }

    #if !os(watchOS)
    /// The hero to the left of the name, where there's `headerWidth` for the name.
    private func beside(_ hero: DetailHero, side: CGFloat, headerWidth: CGFloat = 200) -> some View {
        HStack(alignment: .center, spacing: .readable(28)) {
            view(of: hero, isSquare: true)
                .frame(width: side, height: side)
                .clipShape(.rect(cornerRadius: 12))
                #if os(macOS)
            .shadow(color: .black.opacity(0.18), radius: 14, y: 6)
                #endif
            header
                .frame(minWidth: 200, idealWidth: headerWidth, maxWidth: .infinity)
        }
    }
    #endif

    /// The hero filling a square it's given, or across the screen's width at a height that leaves room under it.
    @ViewBuilder private func view(of hero: DetailHero, isSquare: Bool) -> some View {
        switch hero {
        // Downloaded at the size it's drawn at, rather than at the size that suits the largest screens
        case .artwork(let artwork):
            if isSquare {
                RemoteImage(url: artwork.filling(square: squareSide, scale: displayScale)?.url, contentMode: .fill)
                    .accessibilityHidden(true)
            } else {
                RemoteImage(url: artwork.fitting(height: maximumHeight, scale: displayScale)?.url, aspectRatio: artwork.aspectRatio)
                    .frame(maxWidth: .infinity, maxHeight: maximumHeight)
                    .accessibilityHidden(true)
            }
        case .map(let name, let coordinate, let systemImage):
            VenueMap(name: name, coordinate: coordinate, systemImage: systemImage, height: isSquare ? nil : 240)
        }
    }
}

/// A detail header's links to websites: in a row, or one under another when a row doesn't fit them. tvOS has no web
/// browser, so it has none.
struct DetailLinks<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        #if !os(tvOS) && !os(watchOS)
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) { content }
            VStack(alignment: .leading, spacing: 10) { content }
        }
        #endif
    }
}

/// A link to a website, drawn as a button with an arrow that says it leaves the app.
struct WebsiteButton: View {
    let title: LocalizedStringResource
    let destination: URL

    var body: some View {
        WebLink(destination: destination) {
            HStack(spacing: 6) {
                Text(title)
                Image(systemName: "arrow.up.right")
                    .imageScale(.small)
                    .fontWeight(.semibold)
                    .accessibilityHidden(true)
            }
            .foregroundStyle(.accentText)
        }
        .font(.app(.subheadline).weight(.semibold))
        .pillButton()
        .tint(.accentColor)
    }
}

/// Whether a detail screen's header is on screen. The screen's title in the bar gives way to it.
///
/// `ViewThatFits` can replace one copy of the header with another as a window is resized, and the old one disappears
/// after the new one appears, so each copy reports under its own ID.
@Observable
final class DetailHeaderVisibility {
    private var visible: Set<Namespace.ID> = []
    private(set) var isVisible = false

    func setVisible(_ isOnScreen: Bool, for id: Namespace.ID) {
        if isOnScreen {
            visible.insert(id)
        } else {
            visible.remove(id)
        }
        let anyVisible = !visible.isEmpty
        if isVisible != anyVisible {
            isVisible = anyVisible
        }
    }
}

extension View {
    /// A detail screen's title, with what the screen shows of it when the title alone doesn't say, such as an artist's
    /// show history. The screen opens with them in a `DetailHeader`, so the bar has them only while that isn't on screen:
    /// once it has scrolled away, and while the screen loads. tvOS draws a bar's title over whatever scrolls under it, so
    /// there the header's is the only one.
    func detailTitle(_ title: String, subtitle: LocalizedStringResource? = nil) -> some View {
        #if os(watchOS)
        navigationTitle(title)
        #elseif os(tvOS)
        self
        #else
        modifier(DetailTitle(title: title, subtitle: subtitle))
        #endif
    }
}

#if os(iOS)
private struct DetailTitle: ViewModifier {
    let title: String
    let subtitle: LocalizedStringResource?
    @State private var header = DetailHeaderVisibility()

    func body(content: Content) -> some View {
        content
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    VStack(spacing: 0) {
                        Text(title)
                            .font(.app(.headline))
                        if let subtitle {
                            Text(subtitle)
                                .font(.app(.caption))
                                .foregroundStyle(.secondaryText)
                        }
                    }
                    .lineLimit(1)
                    .opacity(header.isVisible ? 0 : 1)
                    .animation(.easeInOut(duration: 0.2), value: header.isVisible)
                    .accessibilityElement(children: .combine)
                    .accessibilityHidden(header.isVisible || (title.isEmpty && subtitle == nil))
                }
            }
            .environment(header)
    }
}
#elseif os(macOS)
private struct DetailTitle: ViewModifier {
    let title: String
    let subtitle: LocalizedStringResource?
    @State private var header = DetailHeaderVisibility()

    func body(content: Content) -> some View {
        content
            .navigationTitle(title)
            .navigationSubtitle(subtitle.map { Text($0) } ?? Text(verbatim: ""))
            // The window keeps its title, for its menu and for Mission Control.
            .toolbar(removing: header.isVisible ? .title : nil)
            .environment(header)
    }
}
#endif
